import { db } from '../db/client';
import { RMSDashboardWidget } from './types';
import { getRevenueDashboard } from './index';
import { getOccupancyForecastSummary } from './occupancy-forecast';
import { getMarketAnalysis } from './competitor-pricing';
import { calculateRevenueKPIs } from './revenue-kpis';
import { getPickupTrend } from './pickup-analysis';
import { getRevenueAdvisorAdvice } from './revenue-advisor';

export async function getRevenueDashboardData(hotelId: string) {
  const revenue = await getRevenueDashboard(hotelId, 30);
  const kpis = await calculateRevenueKPIs(hotelId, 'monthly');
  const pickup = await getPickupTrend(hotelId, 7);
  const market = await getMarketAnalysis(hotelId);
  const advice = await getRevenueAdvisorAdvice(hotelId, 'active');

  return {
    revenue,
    kpis,
    pickup,
    market,
    advice,
  };
}

export async function getOccupancyDashboardData(hotelId: string) {
  const forecast = await getOccupancyForecastSummary(hotelId);

  const today = new Date().toISOString().slice(0, 10);
  const pgClient = await db.getClient();
  try {
    await pgClient.query("SELECT set_config('app.current_hotel_id', $1::text, true)", [hotelId]);

    const liveOccupancy = await pgClient.query(
      `SELECT COUNT(*)::integer as booked,
              (SELECT COUNT(*)::integer FROM rooms WHERE hotel_id = $1) as total
       FROM bookings WHERE hotel_id = $1 AND status NOT IN ('cancelled', 'pending')
       AND CAST($2 AS DATE) >= check_in AND CAST($2 AS DATE) < check_out`,
      [hotelId, today]
    );

    const roomStatus = await pgClient.query(
      `SELECT status, COUNT(*)::integer as count
       FROM rooms WHERE hotel_id = $1
       GROUP BY status`,
      [hotelId]
    );

    const revenue = await getRevenueDashboard(hotelId, 1);

    return {
      liveOccupancy: liveOccupancy.rows[0]
        ? {
            booked: parseInt(liveOccupancy.rows[0].booked),
            total: parseInt(liveOccupancy.rows[0].total),
            occupancyRate: (parseInt(liveOccupancy.rows[0].booked) / parseInt(liveOccupancy.rows[0].total)) * 100,
          }
        : { booked: 0, total: 0, occupancyRate: 0 },
      roomStatus: Object.fromEntries(roomStatus.rows.map(r => [r.status, parseInt(r.count)])),
      forecast,
      summary: revenue.summary,
    };
  } finally {
    pgClient.release();
  }
}

export async function getForecastDashboardData(hotelId: string) {
  const forecast = await getOccupancyForecastSummary(hotelId);
  const kpis = await calculateRevenueKPIs(hotelId, 'monthly');

  const advice = await getRevenueAdvisorAdvice(hotelId, 'active');

  const avgConfidence = [
    forecast.today.confidence,
    forecast.tomorrow.confidence,
    forecast.day7.confidence,
  ].reduce((a, b) => a + b, 0) / 3;

  return {
    occupancyForecast: forecast,
    currentRevpar: kpis.revpar,
    currentAdr: kpis.adr,
    currentOccupancy: kpis.occupancy,
    avgConfidence: Math.round(avgConfidence),
    advice,
  };
}

export async function getRevenueWidgets(hotelId: string): Promise<RMSDashboardWidget[]> {
  const dash = await getRevenueDashboard(hotelId, 1);
  const s = dash.summary;

  return [
    {
      id: 'revenue-today',
      type: 'metric',
      title: 'Revenue Today',
      data: { value: s.totalRevenue, format: 'currency', trend: s.pickup > 0 ? 'up' : 'down' },
      config: { icon: 'dollar-sign', color: 'green' },
    },
    {
      id: 'revenue-month',
      type: 'metric',
      title: 'Revenue This Month',
      data: { value: s.totalRevenue * 30, format: 'currency' },
      config: { icon: 'calendar', color: 'blue' },
    },
    {
      id: 'adr-metric',
      type: 'metric',
      title: 'Average Daily Rate (ADR)',
      data: { value: s.adr, format: 'currency' },
      config: { icon: 'trending-up', color: 'purple' },
    },
    {
      id: 'revpar-metric',
      type: 'metric',
      title: 'RevPAR',
      data: { value: s.revpar, format: 'currency' },
      config: { icon: 'bar-chart', color: 'indigo' },
    },
    {
      id: 'occupancy-metric',
      type: 'metric',
      title: 'Occupancy',
      data: { value: s.occupancy, format: 'percentage' },
      config: { icon: 'bed', color: 'orange' },
    },
    {
      id: 'forecast-revenue',
      type: 'metric',
      title: 'Forecast Revenue (30d)',
      data: { value: s.forecastRevenue || s.totalRevenue * 30, format: 'currency' },
      config: { icon: 'line-chart', color: 'teal' },
    },
    {
      id: 'pickup-trend',
      type: 'metric',
      title: 'Booking Pickup',
      data: { value: s.pickup, format: 'number' },
      config: { icon: 'activity', color: 'pink' },
    },
  ];
}

export async function getChannelMix(hotelId: string, days: number = 30) {
  const endDate = new Date().toISOString().slice(0, 10);
  const startDate = new Date();
  startDate.setDate(startDate.getDate() - days);

  const res = await db.tenantQuery(hotelId,
    `SELECT COALESCE(source, 'direct') as channel, COUNT(*)::integer as bookings,
            COALESCE(SUM(total_amount), 0)::double precision as revenue
     FROM bookings WHERE status NOT IN ('cancelled', 'pending')
     AND created_at >= $1 AND created_at <= $2
     GROUP BY source ORDER BY revenue DESC`,
    [startDate.toISOString().slice(0, 10), endDate]
  );

  return res.rows.map(r => ({
    channel: r.channel,
    bookings: parseInt(r.bookings),
    revenue: parseFloat(r.revenue),
  }));
}

export async function getRevenueHeatmap(hotelId: string, months: number = 3) {
  const endDate = new Date();
  const startDate = new Date();
  startDate.setMonth(startDate.getMonth() - months);

  const res = await db.tenantQuery(hotelId,
    `SELECT rm.date, rm.occupancy_rate as occupancy, rm.adr,
            rm.occupancy_count as booked,
            (SELECT COUNT(*)::integer FROM rooms WHERE hotel_id = $1) as available
     FROM revenue_metrics rm
     WHERE rm.date >= $2 AND rm.date <= $3
     ORDER BY rm.date ASC`,
    [hotelId, startDate.toISOString().slice(0, 10), endDate.toISOString().slice(0, 10)]
  );

  return res.rows.map(r => ({
    date: r.date instanceof Date ? r.date.toISOString().slice(0, 10) : String(r.date),
    occupancy: parseFloat(r.occupancy),
    adr: parseFloat(r.adr),
    available: parseInt(r.available),
    booked: parseInt(r.booked),
  }));
}

export async function getTopPerformingRooms(hotelId: string, limit: number = 10) {
  const res = await db.tenantQuery(hotelId,
    `SELECT rt.id, rt.name, rt.base_price,
            COUNT(b.id)::integer as booking_count,
            COALESCE(SUM(b.total_amount), 0)::double precision as total_revenue,
            COALESCE(AVG(b.total_amount), 0)::double precision as avg_rate
     FROM room_types rt
     LEFT JOIN rooms r ON r.room_type_id = rt.id
     LEFT JOIN bookings b ON b.room_id = r.id AND b.status NOT IN ('cancelled', 'pending')
     WHERE rt.hotel_id = $1
     GROUP BY rt.id, rt.name, rt.base_price
     ORDER BY total_revenue DESC LIMIT $2`,
    [hotelId, limit]
  );

  return res.rows.map(r => ({
    id: r.id,
    name: r.name,
    basePrice: parseFloat(r.base_price),
    bookingCount: parseInt(r.booking_count),
    totalRevenue: parseFloat(r.total_revenue),
    avgRate: parseFloat(r.avg_rate),
  }));
}
