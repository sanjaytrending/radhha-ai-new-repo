import { db } from '../db/client';
import { PickupData } from './types';

export async function calculateDailyPickup(hotelId: string, dateStr: string): Promise<PickupData> {
  return db.tenantTransaction(hotelId, async (pgClient) => {
    const newRes = await pgClient.query(
      `SELECT COUNT(*)::integer as count FROM bookings
       WHERE hotel_id = $1 AND created_at::date = CAST($2 AS DATE)
       AND status NOT IN ('cancelled', 'pending')`,
      [hotelId, dateStr]
    );

    const cancels = await pgClient.query(
      `SELECT COUNT(*)::integer as count FROM bookings
       WHERE hotel_id = $1 AND status = 'cancelled'
       AND created_at::date = CAST($2 AS DATE)`,
      [hotelId, dateStr]
    );

    const newRevenue = await pgClient.query(
      `SELECT COALESCE(SUM(total_amount), 0)::double precision as revenue
       FROM bookings WHERE hotel_id = $1 AND created_at::date = CAST($2 AS DATE)
       AND status NOT IN ('cancelled', 'pending')`,
      [hotelId, dateStr]
    );

    const bookingWindow = await pgClient.query(
      `SELECT COALESCE(AVG(EXTRACT(EPOCH FROM (created_at - check_in)) / 86400), 0)::double precision as window
       FROM bookings WHERE hotel_id = $1 AND created_at::date = CAST($2 AS DATE)
       AND check_in > created_at`,
      [hotelId, dateStr]
    );

    const leadTime = await pgClient.query(
      `SELECT COALESCE(AVG(EXTRACT(EPOCH FROM (created_at - check_in)) / 86400), 0)::double precision as lead
       FROM bookings WHERE hotel_id = $1 AND created_at::date = CAST($2 AS DATE)`,
      [hotelId, dateStr]
    );

    const lastYearDate = new Date(dateStr);
    lastYearDate.setFullYear(lastYearDate.getFullYear() - 1);
    const lastYearStr = lastYearDate.toISOString().slice(0, 10);

    const paceLastYear = await pgClient.query(
      `SELECT COUNT(*)::integer as count FROM bookings
       WHERE hotel_id = $1 AND created_at::date = CAST($2 AS DATE)
       AND status NOT IN ('cancelled', 'pending')`,
      [hotelId, lastYearStr]
    );

    const lastMonthDate = new Date(dateStr);
    lastMonthDate.setMonth(lastMonthDate.getMonth() - 1);
    const lastMonthStr = lastMonthDate.toISOString().slice(0, 10);

    const paceLastMonth = await pgClient.query(
      `SELECT COUNT(*)::integer as count FROM bookings
       WHERE hotel_id = $1 AND created_at::date = CAST($2 AS DATE)
       AND status NOT IN ('cancelled', 'pending')`,
      [hotelId, lastMonthStr]
    );

    const todayBooking = newRes.rows[0]?.count || 0;
    const lastYearBooking = paceLastYear.rows[0]?.count || 1;
    const lastMonthBooking = paceLastMonth.rows[0]?.count || 1;

    const result: PickupData = {
      date: dateStr,
      newReservations: todayBooking,
      cancellations: cancels.rows[0]?.count || 0,
      netPickup: todayBooking - (cancels.rows[0]?.count || 0),
      bookingWindow: Math.round(parseFloat(bookingWindow.rows[0]?.window || 0) * 100) / 100,
      leadTime: Math.round(parseFloat(leadTime.rows[0]?.lead || 0) * 100) / 100,
      paceVsLastYear: lastYearBooking > 0 ? Math.round(((todayBooking - lastYearBooking) / lastYearBooking) * 10000) / 100 : 0,
      paceVsLastMonth: lastMonthBooking > 0 ? Math.round(((todayBooking - lastMonthBooking) / lastMonthBooking) * 10000) / 100 : 0,
      paceVsForecast: 0,
      pickupRevenue: Math.round(parseFloat(newRevenue.rows[0]?.revenue || 0) * 100) / 100,
    };

    await pgClient.query(
      `INSERT INTO pickup_analysis (hotel_id, date, rooms_picked_up, total_bookings, pickup_rate,
        pace_vs_last_year, pace_vs_last_month)
       VALUES ($1,$2,$3,$4,$5,$6,$7)
       ON CONFLICT (hotel_id, date) DO UPDATE SET
        rooms_picked_up = EXCLUDED.rooms_picked_up, total_bookings = EXCLUDED.total_bookings,
        pickup_rate = EXCLUDED.pickup_rate, pace_vs_last_year = EXCLUDED.pace_vs_last_year,
        pace_vs_last_month = EXCLUDED.pace_vs_last_month`,
      [hotelId, dateStr, result.newReservations, result.newReservations + result.cancellations,
       result.netPickup > 0 ? result.netPickup : 0,
        result.paceVsLastYear, result.paceVsLastMonth]
    );

    return result;
  });
}

export async function getPickupTrend(
  hotelId: string,
  days: number = 30
): Promise<{ daily: PickupData[]; weekly: PickupData[]; monthly: PickupData[] }> {
  const endDate = new Date();
  const startDate = new Date();
  startDate.setDate(startDate.getDate() - days);

  const daily = await db.tenantQuery(hotelId,
    `SELECT * FROM pickup_analysis
     WHERE hotel_id = $1 AND date >= $2 AND date <= $3
     ORDER BY date ASC`,
    [hotelId, startDate.toISOString().slice(0, 10), endDate.toISOString().slice(0, 10)]
  );

  const weekly = await db.tenantQuery(hotelId,
    `SELECT date_trunc('week', date)::date as week,
            SUM(rooms_picked_up)::integer as new_reservations,
            SUM(total_bookings)::integer as total_bookings,
            AVG(pickup_rate)::double precision as pickup_rate
     FROM pickup_analysis
     WHERE hotel_id = $1 AND date >= $2
     GROUP BY date_trunc('week', date)
     ORDER BY week ASC`,
    [hotelId, startDate.toISOString().slice(0, 10)]
  );

  const monthly = await db.tenantQuery(hotelId,
    `SELECT date_trunc('month', date)::date as month,
            SUM(rooms_picked_up)::integer as new_reservations,
            SUM(total_bookings)::integer as total_bookings,
            AVG(pickup_rate)::double precision as pickup_rate
     FROM pickup_analysis
     WHERE hotel_id = $1 AND date >= $2
     GROUP BY date_trunc('month', date)
     ORDER BY month ASC`,
    [hotelId, startDate.toISOString().slice(0, 10)]
  );

  const mapRow = (r: any): PickupData => ({
    date: r.date instanceof Date ? r.date.toISOString().slice(0, 10) : String(r.date || r.week || r.month),
    newReservations: parseInt(r.new_reservations || 0),
    cancellations: 0,
    netPickup: parseInt(r.new_reservations || 0),
    bookingWindow: 0,
    leadTime: 0,
    paceVsLastYear: parseFloat(r.pace_vs_last_year || 0),
    paceVsLastMonth: parseFloat(r.pace_vs_last_month || 0),
    paceVsForecast: 0,
    pickupRevenue: 0,
  });

  return {
    daily: daily.rows.map(mapRow),
    weekly: weekly.rows.map(mapRow),
    monthly: monthly.rows.map(mapRow),
  };
}
