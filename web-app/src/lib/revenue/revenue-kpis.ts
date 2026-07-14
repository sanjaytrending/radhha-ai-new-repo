import { db } from '../db/client';
import { RevenueKPIData } from './types';

function periodDateRange(period: RevenueKPIData['period']): { start: Date; end: Date } {
  const now = new Date();
  const end = new Date(now);
  const start = new Date(now);

  switch (period) {
    case 'daily':
      start.setDate(start.getDate() - 1);
      break;
    case 'weekly':
      start.setDate(start.getDate() - 7);
      break;
    case 'monthly':
      start.setMonth(start.getMonth() - 1);
      break;
    case 'quarterly':
      start.setMonth(start.getMonth() - 3);
      break;
    case 'yearly':
      start.setFullYear(start.getFullYear() - 1);
      break;
  }
  return { start, end };
}

export async function calculateRevenueKPIs(
  hotelId: string,
  period: RevenueKPIData['period'] = 'monthly'
): Promise<RevenueKPIData> {
  return db.tenantTransaction(hotelId, async (pgClient) => {
    const { start, end } = periodDateRange(period);
    const startStr = start.toISOString().slice(0, 10);
    const endStr = end.toISOString().slice(0, 10);

    const totalRoomsRes = await pgClient.query(
      'SELECT COUNT(*)::integer as count FROM rooms WHERE hotel_id = $1',
      [hotelId]
    );
    const totalRooms = totalRoomsRes.rows[0]?.count || 1;

    const metrics = await pgClient.query(
      `SELECT
        COALESCE(AVG(adr), 0)::double precision as avg_adr,
        COALESCE(AVG(revpar), 0)::double precision as avg_revpar,
        COALESCE(AVG(occupancy_rate), 0)::double precision as avg_occupancy,
        COALESCE(SUM(total_revenue), 0)::double precision as total_revenue,
        COALESCE(SUM(occupancy_count), 0)::integer as total_occ_count
       FROM revenue_metrics
       WHERE hotel_id = $1 AND date >= $2 AND date <= $3`,
      [hotelId, startStr, endStr]
    );
    const m = metrics.rows[0];

    const roomsBooked = await pgClient.query(
      `SELECT COUNT(*)::integer as count FROM bookings
       WHERE hotel_id = $1 AND status NOT IN ('cancelled', 'pending')
       AND check_in >= $2 AND check_in <= $3`,
      [hotelId, startStr, endStr]
    );

    const revenueByRoomType = await pgClient.query(
      `SELECT rt.name, COALESCE(SUM(b.total_amount), 0)::double precision as revenue
       FROM bookings b JOIN rooms r ON r.id = b.room_id
       JOIN room_types rt ON rt.id = r.room_type_id
       WHERE b.hotel_id = $1 AND b.status NOT IN ('cancelled', 'pending')
       AND b.check_in >= $2 AND b.check_in <= $3
       GROUP BY rt.name`,
      [hotelId, startStr, endStr]
    );

    const revenueByChannel = await pgClient.query(
      `SELECT COALESCE(source, 'direct') as channel, COALESCE(SUM(total_amount), 0)::double precision as revenue
       FROM bookings WHERE hotel_id = $1 AND status NOT IN ('cancelled', 'pending')
       AND check_in >= $2 AND check_in <= $3
       GROUP BY source`,
      [hotelId, startStr, endStr]
    );

    const totalRevenue = parseFloat(m.total_revenue);
    const occupiedCount = parseInt(roomsBooked.rows[0]?.count || 0);
    const totalBookingCount = parseInt(m.total_occ_count || 0);

    const cancellationsRes = await pgClient.query(
      `SELECT COUNT(*)::integer as cnt FROM bookings
       WHERE hotel_id = $1 AND status = 'cancelled'
       AND check_in >= $2 AND check_in <= $3`,
      [hotelId, startStr, endStr]
    );
    const cancelledCount = parseInt(cancellationsRes.rows[0]?.cnt || 0);

    const totalCreatedRes = await pgClient.query(
      `SELECT COUNT(*)::integer as cnt FROM bookings
       WHERE hotel_id = $1 AND check_in >= $2 AND check_in <= $3`,
      [hotelId, startStr, endStr]
    );
    const totalCreated = parseInt(totalCreatedRes.rows[0]?.cnt || 0);

    const cancellationRate = totalCreated > 0 ? (cancelledCount / totalCreated) * 100 : 0;

    const upgradeRevenueRes = await pgClient.query(
      `SELECT COALESCE(SUM(b.total_amount - rt.base_price), 0)::double precision as upgrade_rev
       FROM bookings b JOIN rooms r ON r.id = b.room_id
       JOIN room_types rt ON rt.id = r.room_type_id
       WHERE b.hotel_id = $1 AND b.status NOT IN ('cancelled', 'pending')
       AND b.check_in >= $2 AND b.check_in <= $3
       AND b.total_amount > rt.base_price`,
      [hotelId, startStr, endStr]
    );

    const ancillaryRevenueRes = await pgClient.query(
      `SELECT COALESCE(SUM(total_amount), 0)::double precision as anc_rev
       FROM bookings WHERE hotel_id = $1 AND status NOT IN ('cancelled', 'pending')
       AND check_in >= $2 AND check_in <= $3
       AND source NOT IN ('website', 'whatsapp')`,
      [hotelId, startStr, endStr]
    );

    return {
      period,
      adr: Math.round(parseFloat(m.avg_adr) * 100) / 100,
      revpar: Math.round(parseFloat(m.avg_revpar) * 100) / 100,
      gopdar: Math.round(parseFloat(m.avg_revpar) * 0.7 * 100) / 100,
      occupancy: Math.round(parseFloat(m.avg_occupancy) * 100) / 100,
      avgLengthOfStay: 0,
      bookingLeadTime: 0,
      revenuePerGuest: occupiedCount > 0 ? Math.round((totalRevenue / occupiedCount) * 100) / 100 : 0,
      revenuePerRoomType: Object.fromEntries(revenueByRoomType.rows.map(r => [r.name, parseFloat(r.revenue)])),
      revenuePerChannel: Object.fromEntries(revenueByChannel.rows.map(r => [r.channel, parseFloat(r.revenue)])),
      revenuePerHotel: totalRevenue,
      cancellationRate: Math.round(cancellationRate * 100) / 100,
      noShowRate: 0,
      upgradeRevenue: Math.round(parseFloat(upgradeRevenueRes.rows[0]?.upgrade_rev || 0) * 100) / 100,
      ancillaryRevenue: Math.round(parseFloat(ancillaryRevenueRes.rows[0]?.anc_rev || 0) * 100) / 100,
      totalRevenue,
    };
  });
}

export async function getKPIHistory(
  hotelId: string,
  period: RevenueKPIData['period'] = 'daily',
  limit: number = 30
) {
  const res = await db.tenantQuery(hotelId,
    `SELECT date, adr, revpar, occupancy_rate, total_revenue, occupancy_count
     FROM revenue_metrics
     WHERE hotel_id = $1
     ORDER BY date DESC LIMIT $2`,
    [hotelId, limit]
  );

  return res.rows.reverse().map(r => ({
    date: r.date instanceof Date ? r.date.toISOString().slice(0, 10) : String(r.date),
    adr: parseFloat(r.adr),
    revpar: parseFloat(r.revpar),
    occupancy: parseFloat(r.occupancy_rate),
    revenue: parseFloat(r.total_revenue),
    avgLos: 0,
    cancellations: 0,
    noShows: 0,
  }));
}
