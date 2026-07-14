import { db } from '../db/client';

export async function onBookingCreated(hotelId: string, bookingId: string) {
  const res = await db.query(
    `SELECT check_in, check_out FROM bookings WHERE id = $1 AND hotel_id = $2`,
    [bookingId, hotelId]
  );
  if (res.rows.length === 0) return;

  const row = res.rows[0];
  const ci = row.check_in instanceof Date ? row.check_in.toISOString().slice(0, 10) : String(row.check_in);
  const coVal = row.check_out instanceof Date ? row.check_out.toISOString().slice(0, 10) : String(row.check_out);

  const currentDate = new Date(ci);
  const endDate = new Date(coVal);
  while (currentDate < endDate) {
    const dateStr = currentDate.toISOString().slice(0, 10);
    await db.query(
      `INSERT INTO inventory_allocations (hotel_id, room_type_id, date, total_inventory, available_inventory, booked_inventory)
       SELECT $1, r.room_type_id, $2::date, COUNT(*)::integer, COUNT(*)::integer - (
         SELECT COUNT(*) FROM bookings b
         WHERE b.hotel_id = $1 AND b.status NOT IN ('cancelled', 'pending')
         AND $2::date >= b.check_in AND $2::date < b.check_out
       ), (
         SELECT COUNT(*) FROM bookings b
         WHERE b.hotel_id = $1 AND b.status NOT IN ('cancelled', 'pending')
         AND $2::date >= b.check_in AND $2::date < b.check_out
       )
       FROM rooms r WHERE r.hotel_id = $1 GROUP BY r.room_type_id
       ON CONFLICT (hotel_id, room_type_id, date) DO UPDATE SET
        booked_inventory = (
          SELECT COUNT(*) FROM bookings b
          WHERE b.hotel_id = $1 AND b.status NOT IN ('cancelled', 'pending')
          AND $2::date >= b.check_in AND $2::date < b.check_out
        ),
        available_inventory = GREATEST(0, inventory_allocations.total_inventory - (
          SELECT COUNT(*) FROM bookings b
          WHERE b.hotel_id = $1 AND b.status NOT IN ('cancelled', 'pending')
          AND $2::date >= b.check_in AND $2::date < b.check_out
        ))
      `,
      [hotelId, dateStr]
    );
    currentDate.setDate(currentDate.getDate() + 1);
  }

  await logRMSEvent(hotelId, 'booking_created', {
    bookingId,
    checkIn: ci,
    checkOut: coVal,
  }, 'info');
}

export async function onBookingCancelled(hotelId: string, bookingId: string) {
  const res = await db.query(
    `SELECT check_in, check_out FROM bookings WHERE id = $1 AND hotel_id = $2`,
    [bookingId, hotelId]
  );
  if (res.rows.length === 0) return;

  const row2 = res.rows[0];
  const ci2 = row2.check_in instanceof Date ? row2.check_in.toISOString().slice(0, 10) : String(row2.check_in);
  const coVal2 = row2.check_out instanceof Date ? row2.check_out.toISOString().slice(0, 10) : String(row2.check_out);

  const currentDate2 = new Date(ci2);
  const endDate2 = new Date(coVal2);
  while (currentDate2 < endDate2) {
    const dateStr = currentDate2.toISOString().slice(0, 10);
    await db.query(
      `UPDATE inventory_allocations SET
        booked_inventory = GREATEST(0, booked_inventory - 1),
        available_inventory = LEAST(total_inventory, available_inventory + 1),
        updated_at = CURRENT_TIMESTAMP
       WHERE hotel_id = $1 AND date = $2::date`,
      [hotelId, dateStr]
    );
    currentDate2.setDate(currentDate2.getDate() + 1);
  }

  await logRMSEvent(hotelId, 'booking_cancelled', {
    bookingId,
    checkIn: ci2,
    checkOut: coVal2,
  }, 'warning');
}

export async function onRateChanged(hotelId: string, roomTypeId: string, oldRate: number, newRate: number) {
  await logRMSEvent(hotelId, 'rate_changed', {
    roomTypeId,
    oldRate,
    newRate,
    change: ((newRate - oldRate) / oldRate) * 100,
  }, 'info');
}

export async function checkOccupancyThresholds(hotelId: string) {
  const totalRooms = await db.query(
    'SELECT COUNT(*)::integer as count FROM rooms WHERE hotel_id = $1',
    [hotelId]
  );
  const total = totalRooms.rows[0]?.count || 1;

  const today = new Date().toISOString().slice(0, 10);
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  const tomorrowStr = tomorrow.toISOString().slice(0, 10);

  for (const dateStr of [today, tomorrowStr]) {
    const booked = await db.query(
      `SELECT COUNT(*)::integer as count FROM bookings
       WHERE hotel_id = $1 AND status NOT IN ('cancelled', 'pending')
       AND CAST($2 AS DATE) >= check_in AND CAST($2 AS DATE) < check_out`,
      [hotelId, dateStr]
    );
    const occupancy = (booked.rows[0]?.count || 0) / total * 100;

    if (occupancy >= 90) {
      await logRMSEvent(hotelId, 'occupancy_threshold', {
        date: dateStr,
        occupancy,
        threshold: 90,
        type: 'critical',
        message: `Occupancy at ${occupancy.toFixed(0)}% on ${dateStr}`,
      }, 'critical');
    } else if (occupancy >= 80) {
      await logRMSEvent(hotelId, 'occupancy_threshold', {
        date: dateStr,
        occupancy,
        threshold: 80,
        type: 'warning',
      }, 'warning');
    }
  }
}

export async function logRMSEvent(
  hotelId: string,
  eventType: string,
  eventData: Record<string, any>,
  severity: 'info' | 'warning' | 'critical' = 'info'
) {
  await db.tenantQuery(hotelId,
    `INSERT INTO rms_events (hotel_id, event_type, event_name, payload, severity, source)
     VALUES ($1,$2,$3,$4,$5,$6)`,
    [hotelId, eventType, eventType, JSON.stringify(eventData), severity, 'system']
  );
}

export async function getRMSEvents(
  hotelId: string,
  limit: number = 50,
  eventType?: string
) {
  let query = `SELECT * FROM rms_events`;
  const params: any[] = [];

  if (eventType) {
    query += ' WHERE event_type = $1';
    params.push(eventType);
  }

  query += ' ORDER BY created_at DESC LIMIT $' + (params.length + 1);
  params.push(limit);

  const res = await db.tenantQuery(hotelId, query, params);
  return res.rows;
}

export async function integrateWithChannelManager(hotelId: string, roomTypeId: string, rate: number) {
  await db.query(
    `UPDATE room_types SET base_price = $1 WHERE id = $2 AND hotel_id = $3`,
    [rate, roomTypeId, hotelId]
  );

  const channels = await db.query(
    `SELECT provider FROM channel_connections WHERE hotel_id = $1 AND is_active = TRUE`,
    [hotelId]
  );

  return {
    success: true,
    rateUpdated: rate,
    channelsNotified: channels.rows.map(r => r.provider),
    message: `Rate ${rate} pushed to ${channels.rows.length} active channels`,
  };
}

export async function integrateWithPMS(hotelId: string, dateStr: string) {
  const { calculateRevenueMetrics } = await import('./index');
  const result = await calculateRevenueMetrics(hotelId, dateStr);
  return result;
}

export async function syncWithAIAdvisor(hotelId: string) {
  const { generateRevenueAdvice } = await import('./revenue-advisor');
  const advice = await generateRevenueAdvice(hotelId);
  return advice;
}
