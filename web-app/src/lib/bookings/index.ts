import { db } from '../db/client';
import { PoolClient } from 'pg';

/**
 * Generates a human-readable booking reference number.
 * Format: RDH-YYYYMMDD-XXXX (where XXXX is random alphanumeric)
 */
export function generateBookingReference(): string {
  const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  let randStr = '';
  for (let i = 0; i < 8; i++) {
    randStr += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return `RDH-${dateStr}-${randStr}`;
}

export interface PricingDetails {
  subtotal: number;
  taxAmount: number;
  discountAmount: number;
  totalAmount: number;
  nights: number;
}

/**
 * Synchronously computes pricing details based on room base price and dates.
 * Default tax rate is 18% GST.
 */
export function calculatePricingDetails(
  basePrice: number,
  checkIn: string,
  checkOut: string,
  discountAmount: number = 0
): PricingDetails {
  const inDate = new Date(checkIn);
  const outDate = new Date(checkOut);
  const diffMs = outDate.getTime() - inDate.getTime();
  const nights = Math.ceil(diffMs / (1000 * 60 * 60 * 24));

  if (nights <= 0) {
    throw new Error('Check-out date must be after check-in date.');
  }

  const subtotal = basePrice * nights;
  const taxAmount = Math.round(subtotal * 0.18 * 100) / 100; // 18% tax
  const totalAmount = Math.max(0, subtotal + taxAmount - discountAmount);

  return {
    subtotal: Math.round(subtotal * 100) / 100,
    taxAmount,
    discountAmount: Math.round(discountAmount * 100) / 100,
    totalAmount: Math.round(totalAmount * 100) / 100,
    nights,
  };
}

/**
 * Computes pricing details based on room type base price and duration.
 * Default tax rate is 18% GST.
 */
export async function calculateBookingPrice(
  hotelId: string,
  roomTypeId: string,
  checkIn: string,
  checkOut: string,
  discountAmount: number = 0
): Promise<PricingDetails> {
  const query = `
    SELECT base_price FROM room_types 
    WHERE id = $1 AND hotel_id = $2
  `;
  const res = await db.tenantQuery(hotelId, query, [roomTypeId, hotelId]);
  if (res.rowCount === 0) {
    throw new Error('Room type not found.');
  }

  const basePrice = parseFloat(res.rows[0].base_price);
  return calculatePricingDetails(basePrice, checkIn, checkOut, discountAmount);
}

/**
 * Performs database-level checks to verify if a room is vacant and unblocked.
 * Must be executed inside a transaction using an active client connection to maintain locking integrity.
 */
export async function checkRoomAvailability(
  client: PoolClient,
  hotelId: string,
  roomId: string,
  checkIn: string,
  checkOut: string
): Promise<{ vacant: boolean; reason?: string }> {
  // 0. Pessimistically lock the Room record itself first to serialize concurrent queries for this room.
  // This guarantees overlapping checks are serialized even if no prior bookings exist.
  const lockRoomQuery = `SELECT id FROM rooms WHERE id = $1 FOR UPDATE`;
  await client.query(lockRoomQuery, [roomId]);

  // 1. Check for overlapping bookings (non-cancelled)
  const overlappingQuery = `
    SELECT id, booking_reference 
    FROM bookings
    WHERE hotel_id = $1 
      AND room_id = $2 
      AND status != 'cancelled'
      AND (check_in < $3 AND check_out > $4)
    FOR UPDATE
  `;
  const overlappingRes = await client.query(overlappingQuery, [hotelId, roomId, checkOut, checkIn]);


  if (overlappingRes.rowCount && overlappingRes.rowCount > 0) {
    return {
      vacant: false,
      reason: `Room is already occupied under booking reference ${overlappingRes.rows[0].booking_reference} for the requested dates.`
    };
  }

  // 2. Check for active room blocks (maintenance, cleaning, vip_hold, internal_use)
  const blocksQuery = `
    SELECT id, block_type, reason 
    FROM room_blocks
    WHERE hotel_id = $1
      AND room_id = $2
      AND (start_time < CAST($3 || ' 23:59:59' AS TIMESTAMP) AND end_time > CAST($4 || ' 00:00:00' AS TIMESTAMP))
    FOR UPDATE
  `;
  const blocksRes = await client.query(blocksQuery, [hotelId, roomId, checkOut, checkIn]);

  if (blocksRes.rowCount && blocksRes.rowCount > 0) {
    const block = blocksRes.rows[0];
    return {
      vacant: false,
      reason: `Room is blocked for ${block.block_type}. Reason: ${block.reason || 'None'}`
    };
  }

  return { vacant: true };
}

/**
 * Logs a booking modification/creation log in the booking_history table.
 */
export async function logBookingHistory(
  client: PoolClient,
  hotelId: string,
  bookingId: string,
  userId: string | null,
  previousStatus: string | null,
  newStatus: string | null,
  changes: Record<string, any>
): Promise<void> {
  const query = `
    INSERT INTO booking_history (hotel_id, booking_id, user_id, previous_status, new_status, changes)
    VALUES ($1, $2, $3, $4, $5, $6)
  `;
  await client.query(query, [
    hotelId,
    bookingId,
    userId,
    previousStatus,
    newStatus,
    JSON.stringify(changes)
  ]);
}

/**
 * Logs a transactional metrics event in the analytics_events table.
 */
export async function logAnalyticsEvent(
  client: PoolClient,
  hotelId: string,
  eventName: string,
  entityType: string | null,
  entityId: string | null,
  metadata: Record<string, any>
): Promise<void> {
  const query = `
    INSERT INTO analytics_events (hotel_id, event_name, entity_type, entity_id, metadata)
    VALUES ($1, $2, $3, $4, $5)
  `;
  await client.query(query, [
    hotelId,
    eventName,
    entityType,
    entityId,
    JSON.stringify(metadata)
  ]);
}
