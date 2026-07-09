/**
 * Radha AI — Channel Manager Outbound Sync Engine
 * Computes availability allotments, pricing, and restrictions, and enqueues sync tasks.
 */

import { db } from '../../db/client';
import { enqueueSyncJob } from '../queue';
import type { 
  ChannelProvider, 
  AvailabilityPayload, 
  RatePayload, 
  RestrictionPayload 
} from '../types';
import { getChildLogger } from '../../logger';

const logger = getChildLogger('channel-sync-engine');

/**
 * Triggers outbound synchronization for a specific room type and hotel.
 * Default date range: next 30 days.
 */
export async function triggerOutboundSync(
  hotelId: string,
  roomTypeId: string,
  syncType: 'availability' | 'rates' | 'restrictions' | 'all',
  startDate?: string,
  endDate?: string
): Promise<void> {
  const startStr = startDate || new Date().toISOString().slice(0, 10);
  const end = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
  const endStr = endDate || end.toISOString().slice(0, 10);

  logger.info(
    { hotelId, roomTypeId, syncType, startStr, endStr },
    'Triggering outbound sync'
  );

  // 1. Get active channel connections
  const connectionsRes = await db.tenantQuery(
    hotelId,
    'SELECT provider FROM channel_connections WHERE hotel_id = $1 AND is_active = TRUE',
    [hotelId]
  );

  if (connectionsRes.rowCount === 0) {
    logger.info({ hotelId }, 'No active channel connections configured. Skipping outbound sync.');
    return;
  }

  const activeProviders = connectionsRes.rows.map((row: any) => row.provider as ChannelProvider);

  for (const provider of activeProviders) {
    // 2. Fetch rate plan mapping for this provider
    const ratePlanRes = await db.tenantQuery(
      hotelId,
      `SELECT * FROM channel_rate_plans 
       WHERE hotel_id = $1 AND room_type_id = $2 AND provider = $3 AND is_active = TRUE`,
      [hotelId, roomTypeId, provider]
    );

    if (ratePlanRes.rowCount === 0) {
      logger.info({ provider, roomTypeId }, 'No active rate plan mapping. Skipping sync.');
      continue;
    }

    const ratePlan = ratePlanRes.rows[0];
    const otaRoomTypeId = ratePlan.ota_room_type_id;
    const otaRatePlanId = ratePlan.ota_rate_plan_id;

    if (!otaRoomTypeId || !otaRatePlanId) {
      logger.warn({ provider, ratePlan }, 'Mapping details missing. Skipping sync.');
      continue;
    }

    // 3. Compute and Queue Availability (Allotment)
    if (syncType === 'availability' || syncType === 'all') {
      const availabilityPayloads = await computeDailyAvailability(
        hotelId,
        roomTypeId,
        otaRoomTypeId,
        startStr,
        endStr,
        ratePlan.allotment_override
      );
      
      if (availabilityPayloads.length > 0) {
        await enqueueSyncJob(hotelId, provider, 'availability', availabilityPayloads);
      }
    }

    // 4. Compute and Queue Rates
    if (syncType === 'rates' || syncType === 'all') {
      const ratePayloads = await computeDailyRates(
        hotelId,
        roomTypeId,
        otaRoomTypeId,
        otaRatePlanId,
        startStr,
        endStr,
        ratePlan.rate_override
      );
      
      if (ratePayloads.length > 0) {
        await enqueueSyncJob(hotelId, provider, 'rates', ratePayloads);
      }
    }

    // 5. Compute and Queue Restrictions
    if (syncType === 'restrictions' || syncType === 'all') {
      const restrictionPayloads = await computeDailyRestrictions(
        roomTypeId,
        otaRoomTypeId,
        ratePlan,
        startStr,
        endStr
      );
      
      if (restrictionPayloads.length > 0) {
        await enqueueSyncJob(hotelId, provider, 'restrictions', restrictionPayloads);
      }
    }
  }
}

/**
 * Calculates net available rooms per day for a room type.
 */
async function computeDailyAvailability(
  hotelId: string,
  roomTypeId: string,
  otaRoomTypeId: string,
  startDate: string,
  endDate: string,
  allotmentOverride: number | null
): Promise<AvailabilityPayload[]> {
  const query = `
    WITH dates AS (
      SELECT d::date AS date
      FROM generate_series($3::date, $4::date, '1 day'::interval) d
    ),
    room_count AS (
      SELECT COUNT(*)::integer AS total_rooms
      FROM rooms
      WHERE room_type_id = $2 AND hotel_id = $1
    ),
    occupied_counts AS (
      SELECT d.date, COUNT(b.id)::integer AS occupied
      FROM dates d
      LEFT JOIN bookings b ON b.hotel_id = $1
        AND b.room_id IN (SELECT id FROM rooms WHERE room_type_id = $2)
        AND b.status != 'cancelled'
        AND b.check_in <= d.date
        AND b.check_out > d.date
      GROUP BY d.date
    ),
    blocked_counts AS (
      SELECT d.date, COUNT(rb.id)::integer AS blocked
      FROM dates d
      LEFT JOIN room_blocks rb ON rb.hotel_id = $1
        AND rb.room_id IN (SELECT id FROM rooms WHERE room_type_id = $2)
        AND rb.start_time <= (d.date + TIME '23:59:59')
        AND rb.end_time >= (d.date + TIME '00:00:00')
      GROUP BY d.date
    )
    SELECT 
      d.date::text AS date,
      rc.total_rooms AS total,
      COALESCE(oc.occupied, 0) AS occupied,
      COALESCE(bc.blocked, 0) AS blocked,
      GREATEST(0, rc.total_rooms - COALESCE(oc.occupied, 0) - COALESCE(bc.blocked, 0)) AS available
    FROM dates d
    CROSS JOIN room_count rc
    LEFT JOIN occupied_counts oc ON d.date = oc.date
    LEFT JOIN blocked_counts bc ON d.date = bc.date
    ORDER BY d.date
  `;

  const res = await db.tenantQuery(hotelId, query, [
    hotelId,
    roomTypeId,
    startDate,
    endDate,
  ]);

  return res.rows.map((row: any) => {
    let availableCount = row.available;
    
    // Apply override if set (cap availability)
    if (allotmentOverride !== null && allotmentOverride !== undefined) {
      availableCount = Math.min(availableCount, allotmentOverride);
    }

    return {
      room_type_id: roomTypeId,
      ota_room_type_id: otaRoomTypeId,
      date: row.date,
      available_count: availableCount,
    };
  });
}

/**
 * Computes pricing per day for a room type rate plan.
 */
async function computeDailyRates(
  hotelId: string,
  roomTypeId: string,
  otaRoomTypeId: string,
  otaRatePlanId: string,
  startDate: string,
  endDate: string,
  rateOverride: number | null
): Promise<RatePayload[]> {
  // Fetch base price
  const baseRes = await db.tenantQuery(
    hotelId,
    'SELECT base_price FROM room_types WHERE id = $1 AND hotel_id = $2 LIMIT 1',
    [roomTypeId, hotelId]
  );

  if (baseRes.rowCount === 0) return [];
  const basePrice = parseFloat(baseRes.rows[0].base_price);
  const finalRate = rateOverride !== null && rateOverride !== undefined ? rateOverride : basePrice;

  // Generate series of dates
  const datesQuery = `
    SELECT d::date::text AS date
    FROM generate_series($1::date, $2::date, '1 day'::interval) d
  `;
  const datesRes = await db.query(datesQuery, [startDate, endDate]);

  return datesRes.rows.map((row: any) => ({
    room_type_id: roomTypeId,
    ota_room_type_id: otaRoomTypeId,
    ota_rate_plan_id: otaRatePlanId,
    date: row.date,
    rate: finalRate,
    currency: 'INR',
  }));
}

/**
 * Computes restrictions per day.
 */
async function computeDailyRestrictions(
  roomTypeId: string,
  otaRoomTypeId: string,
  ratePlan: any,
  startDate: string,
  endDate: string
): Promise<RestrictionPayload[]> {
  const datesQuery = `
    SELECT d::date::text AS date
    FROM generate_series($1::date, $2::date, '1 day'::interval) d
  `;
  const datesRes = await db.query(datesQuery, [startDate, endDate]);

  return datesRes.rows.map((row: any) => ({
    room_type_id: roomTypeId,
    ota_room_type_id: otaRoomTypeId,
    date: row.date,
    min_stay: ratePlan.min_stay,
    max_stay: ratePlan.max_stay,
    stop_sell: ratePlan.stop_sell,
    closed_to_arrival: ratePlan.closed_to_arrival,
    closed_to_departure: ratePlan.closed_to_departure,
  }));
}
