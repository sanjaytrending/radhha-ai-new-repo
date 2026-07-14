import { db } from '../db/client';
import { OccupancyForecast } from './types';

const FORECAST_PERIODS = [1, 7, 14, 30, 60, 90, 180] as const;

export async function calculateOccupancyForecast(
  hotelId: string,
  days: number = 30
): Promise<OccupancyForecast[]> {
  return db.tenantTransaction(hotelId, async (pgClient) => {
    const totalRoomsRes = await pgClient.query(
      'SELECT COUNT(*)::integer as count FROM rooms WHERE hotel_id = $1',
      [hotelId]
    );
    const totalRooms = totalRoomsRes.rows[0]?.count || 1;

    const today = new Date();
    const endDate = new Date(today);
    endDate.setDate(endDate.getDate() + days);

    const bookings = await pgClient.query(
      `SELECT id, total_amount::double precision, check_in, check_out, status, source
       FROM bookings WHERE hotel_id = $1 AND status NOT IN ('cancelled', 'pending')
       AND check_in < CAST($2 AS DATE) AND check_out > CAST($3 AS DATE)`,
      [hotelId, endDate.toISOString().slice(0, 10), today.toISOString().slice(0, 10)]
    );

    const historicalMetrics = await pgClient.query(
      `SELECT date, occupancy_rate, adr FROM revenue_metrics
       WHERE hotel_id = $1 AND date >= CAST($2 AS DATE) - INTERVAL '90 days'
       ORDER BY date ASC`,
      [hotelId, today.toISOString().slice(0, 10)]
    );

    const historicalOccupancy = historicalMetrics.rows.map(r => parseFloat(r.occupancy_rate));
    const avgHistoricalOccupancy = historicalOccupancy.length > 0
      ? historicalOccupancy.reduce((a, b) => a + b, 0) / historicalOccupancy.length
      : 50;

    const existingForecasts = await pgClient.query(
      `SELECT date, predicted_occupancy, confidence_lower, confidence_upper
       FROM demand_forecasts WHERE hotel_id = $1
       AND date >= CAST($2 AS DATE) AND date <= CAST($3 AS DATE)
       ORDER BY date ASC`,
      [hotelId, today.toISOString().slice(0, 10), endDate.toISOString().slice(0, 10)]
    );
    const forecastMap = new Map<string, { occ: number; low: number; high: number }>();
    for (const f of existingForecasts.rows) {
      const fd = f.date instanceof Date ? f.date.toISOString().slice(0, 10) : String(f.date);
      forecastMap.set(fd, {
        occ: parseFloat(f.predicted_occupancy),
        low: parseFloat(f.confidence_lower),
        high: parseFloat(f.confidence_upper),
      });
    }

    const forecasts: OccupancyForecast[] = [];

    for (let i = 0; i <= days; i++) {
      const d = new Date(today);
      d.setDate(d.getDate() + i);
      const dateStr = d.toISOString().slice(0, 10);

      const matching = bookings.rows.filter((b: any) => {
        const ci = new Date(b.check_in);
        const co = new Date(b.check_out);
        const target = d;
        return target >= ci && target < co;
      });

      const bookedCount = matching.length;
      const existing = forecastMap.get(dateStr);

      let predictedOccupancy: number;
      let confidenceLow: number;
      let confidenceHigh: number;

      if (existing) {
        predictedOccupancy = existing.occ;
        confidenceLow = existing.low;
        confidenceHigh = existing.high;
      } else {
        const daysFromToday = i;
        const dayOfWeek = d.getDay();
        const isWeekend = dayOfWeek === 0 || dayOfWeek === 6;

        const seasonalFactor = 1 + Math.sin((d.getMonth() / 12) * Math.PI * 2) * 0.15;
        const weeklyFactor = isWeekend ? 1.2 : 0.9;
        const bookingFactor = 1 - Math.exp(-daysFromToday * 0.05);
        const confirmedPct = (bookedCount / totalRooms) * 100;

        predictedOccupancy = Math.min(100, Math.max(0,
          confirmedPct + (avgHistoricalOccupancy * seasonalFactor * weeklyFactor * bookingFactor)
        ));
        confidenceLow = Math.max(0, predictedOccupancy - 15 - daysFromToday * 0.3);
        confidenceHigh = Math.min(100, predictedOccupancy + 15 + daysFromToday * 0.3);
      }

      const unsoldRooms = totalRooms - bookedCount;
      const bestCase = Math.min(100, predictedOccupancy + 10);
      const worstCase = Math.max(0, predictedOccupancy - 10);
      const confidence = Math.max(50, Math.min(98, 90 - i * 0.3));

      forecasts.push({
        date: dateStr,
        predictedOccupancy: Math.round(predictedOccupancy * 100) / 100,
        bestCase: Math.round(bestCase * 100) / 100,
        expectedCase: Math.round(predictedOccupancy * 100) / 100,
        worstCase: Math.round(worstCase * 100) / 100,
        totalInventory: totalRooms,
        unsoldRooms: Math.max(0, totalRooms - Math.round((predictedOccupancy / 100) * totalRooms)),
        bookedRooms: Math.round((predictedOccupancy / 100) * totalRooms),
        confidence: Math.round(confidence),
      });
    }

    return forecasts;
  });
}

export interface OccupancyForecastSummary {
  today: OccupancyForecast;
  tomorrow: OccupancyForecast;
  day7: OccupancyForecast;
  day14: OccupancyForecast;
  day30: OccupancyForecast;
  day60: OccupancyForecast;
  day90: OccupancyForecast;
  day180: OccupancyForecast;
  curve: OccupancyForecast[];
}

export async function getOccupancyForecastSummary(hotelId: string): Promise<OccupancyForecastSummary> {
  const full = await calculateOccupancyForecast(hotelId, 180);

  const getByDayOffset = (offset: number): OccupancyForecast => {
    const target = new Date();
    target.setDate(target.getDate() + offset);
    const targetStr = target.toISOString().slice(0, 10);
    return full.find(f => f.date === targetStr) || full[0];
  };

  return {
    today: getByDayOffset(0),
    tomorrow: getByDayOffset(1),
    day7: getByDayOffset(7),
    day14: getByDayOffset(14),
    day30: getByDayOffset(30),
    day60: getByDayOffset(60),
    day90: getByDayOffset(90),
    day180: getByDayOffset(180),
    curve: full,
  };
}
