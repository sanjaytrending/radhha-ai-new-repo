import { db } from '../db/client';
import { RevenueDashboardData } from './types';

export async function getRevenueDashboard(hotelId: string, days: number = 90): Promise<RevenueDashboardData> {
  const pgClient = await db.getClient();
  try {
    await pgClient.query("SELECT set_config('app.current_hotel_id', $1::text, true)", [hotelId]);

    const endDate = new Date();
    const startDate = new Date();
    startDate.setDate(startDate.getDate() - days);

    const metrics = await pgClient.query(
      `SELECT 
        COALESCE(AVG(adr), 0) as avg_adr,
        COALESCE(AVG(revpar), 0) as avg_revpar,
        COALESCE(AVG(occupancy_rate), 0) as avg_occupancy,
        COALESCE(SUM(total_revenue), 0) as total_revenue,
        COALESCE(AVG(occupancy_count), 0) as avg_los
      FROM revenue_metrics
      WHERE hotel_id = $1 AND date >= $2 AND date <= $3`,
      [hotelId, startDate.toISOString().slice(0,10), endDate.toISOString().slice(0,10)]
    );
    const s = metrics.rows[0];

    const latestMetrics = await pgClient.query(
      `SELECT occupancy_rate, adr, revpar, total_revenue
       FROM revenue_metrics
       WHERE hotel_id = $1
       ORDER BY date DESC LIMIT 1`,
      [hotelId]
    );
    const latest = latestMetrics.rows[0];

    const trends = await pgClient.query(
      `SELECT date, adr, revpar, occupancy_rate, total_revenue
       FROM revenue_metrics
       WHERE hotel_id = $1 AND date >= $2
       ORDER BY date ASC`,
      [hotelId, startDate.toISOString().slice(0,10)]
    );

    const heatmap = await pgClient.query(
      `SELECT date, occupancy_rate, adr, occupancy_count,
              (SELECT COUNT(*)::integer FROM rooms WHERE hotel_id = $1) as total_rooms
       FROM revenue_metrics
       WHERE hotel_id = $1 AND date >= $2
       ORDER BY date ASC`,
      [hotelId, startDate.toISOString().slice(0,10)]
    );

    const forecasts = await pgClient.query(
      `SELECT date, predicted_occupancy, predicted_adr, confidence_lower, confidence_upper
       FROM demand_forecasts
       WHERE hotel_id = $1 AND date >= $2
       ORDER BY date ASC
       LIMIT 30`,
      [hotelId, endDate.toISOString().slice(0,10)]
    );

    const recommendations = await pgClient.query(
      `SELECT r.*, rt.name as room_type_name
       FROM rate_recommendations r
       LEFT JOIN room_types rt ON r.room_type_id = rt.id
       WHERE r.hotel_id = $1 AND r.status = 'pending'
       ORDER BY r.confidence DESC
       LIMIT 20`,
      [hotelId]
    );

    const pricing = await pgClient.query(
      `SELECT id, name, rule_type, adjustment_type, adjustment_value, is_active, priority
       FROM dynamic_pricing_rules
       WHERE hotel_id = $1
       ORDER BY priority ASC`,
      [hotelId]
    );

    return {
      summary: {
        adr: latest ? parseFloat(latest.adr) : parseFloat(s.avg_adr),
        revpar: latest ? parseFloat(latest.revpar) : parseFloat(s.avg_revpar),
        occupancy: latest ? parseFloat(latest.occupancy_rate) : parseFloat(s.avg_occupancy),
        totalRevenue: parseFloat(s.total_revenue),
        pickup: 0,
        forecastOccupancy: 0,
        forecastRevenue: 0,
        avgLos: parseFloat(s.avg_los),
        gopdar: parseFloat(s.avg_revpar) * 0.7,
        revenuePerGuest: 0,
        cancellationRate: 0,
        noShowRate: 0,
      },
      trends: trends.rows.map(r => ({
        date: r.date instanceof Date ? r.date.toISOString().slice(0,10) : String(r.date),
        adr: parseFloat(r.adr),
        revpar: parseFloat(r.revpar),
        occupancy: parseFloat(r.occupancy_rate),
        revenue: parseFloat(r.total_revenue),
      })),
      heatmap: heatmap.rows.map(r => {
        const booked = parseInt(r.occupancy_count);
        const total = parseInt(r.total_rooms) || 0;
        return {
          date: r.date instanceof Date ? r.date.toISOString().slice(0,10) : String(r.date),
          occupancy: parseFloat(r.occupancy_rate),
          adr: parseFloat(r.adr),
          available: Math.max(0, total - booked),
          booked,
        };
      }),
      forecasts: forecasts.rows.map(r => ({
        date: r.date instanceof Date ? r.date.toISOString().slice(0,10) : String(r.date),
        predictedOccupancy: parseFloat(r.predicted_occupancy),
        predictedAdr: parseFloat(r.predicted_adr),
        demandLevel: 'medium',
        confidenceLow: parseFloat(r.confidence_lower),
        confidenceHigh: parseFloat(r.confidence_upper),
      })),
      recommendations: recommendations.rows.map(r => ({
        id: r.id,
        roomTypeId: r.room_type_id,
        roomTypeName: r.room_type_name || 'Unknown',
        currentRate: parseFloat(r.base_rate),
        recommendedRate: parseFloat(r.recommended_rate),
        confidence: parseFloat(r.confidence),
        reasoning: r.reasoning || '',
        factors: Array.isArray(r.factors) ? r.factors : [],
        date: r.date instanceof Date ? r.date.toISOString().slice(0,10) : String(r.date),
      })),
      dynamicPricing: pricing.rows.map(r => ({
        id: r.id,
        name: r.name,
        ruleType: r.rule_type,
        adjustmentType: r.adjustment_type,
        adjustmentValue: parseFloat(r.adjustment_value),
        isActive: r.is_active,
        priority: r.priority,
      })),
    };
  } finally {
    pgClient.release();
  }
}

export async function calculateRevenueMetrics(hotelId: string, dateStr: string) {
  return db.tenantTransaction(hotelId, async (pgClient) => {
    const roomsRes = await pgClient.query(
      'SELECT COUNT(*)::integer as count FROM rooms WHERE hotel_id = $1',
      [hotelId]
    );
    const totalRooms = roomsRes.rows[0]?.count || 0;
    if (totalRooms === 0) {
      return { success: true, message: 'No rooms' };
    }

    const activeRes = await pgClient.query(
      `SELECT id, check_in, check_out, total_amount::double precision
       FROM bookings
       WHERE hotel_id = $1 AND status NOT IN ('cancelled', 'pending')
         AND (CAST($2 AS DATE) >= check_in AND CAST($2 AS DATE) < check_out)`,
      [hotelId, dateStr]
    );
    const occupiedRooms = activeRes.rowCount || 0;

    let dailyRevenue = 0;
    for (const b of activeRes.rows) {
      const checkIn = new Date(b.check_in);
      const checkOut = new Date(b.check_out);
      const nights = Math.max(1, Math.ceil((checkOut.getTime() - checkIn.getTime()) / 86400000));
      dailyRevenue += parseFloat(b.total_amount) / nights;
    }

    const occupancyRate = totalRooms > 0 ? (occupiedRooms / totalRooms) * 100 : 0;
    const adr = occupiedRooms > 0 ? dailyRevenue / occupiedRooms : 0;
    const revpar = totalRooms > 0 ? dailyRevenue / totalRooms : 0;

    await pgClient.query(
      `INSERT INTO revenue_metrics (
        hotel_id, date, adr, revpar, occupancy_rate, occupancy_count, total_revenue, room_revenue,
        other_revenue, source
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
      ON CONFLICT (hotel_id, date) DO UPDATE SET
        adr = EXCLUDED.adr, revpar = EXCLUDED.revpar,
        occupancy_rate = EXCLUDED.occupancy_rate,
        occupancy_count = EXCLUDED.occupancy_count,
        total_revenue = EXCLUDED.total_revenue,
        room_revenue = EXCLUDED.room_revenue,
        other_revenue = EXCLUDED.other_revenue`,
      [
        hotelId, dateStr, adr.toFixed(2), revpar.toFixed(2),
        occupancyRate.toFixed(2), occupiedRooms, dailyRevenue.toFixed(2), dailyRevenue.toFixed(2),
        '0', 'api',
      ]
    );

    return { success: true, adr, revpar, occupancy: occupancyRate };
  });
}

export async function generateDynamicPricingRecommendations(hotelId: string) {
  const pgClient = await db.getClient();
  try {
    await pgClient.query("SELECT set_config('app.current_hotel_id', $1::text, true)", [hotelId]);

    const rules = await pgClient.query(
      `SELECT r.*, rt.name as room_type_name, rt.base_price
       FROM dynamic_pricing_rules r
       LEFT JOIN room_types rt ON r.room_type_id = rt.id
       WHERE r.hotel_id = $1 AND r.is_active = TRUE
       ORDER BY r.priority ASC`,
      [hotelId]
    );

    const today = new Date().toISOString().slice(0,10);
    const next30: string[] = [];
    for (let i = 0; i < 30; i++) {
      const d = new Date();
      d.setDate(d.getDate() + i);
      next30.push(d.toISOString().slice(0,10));
    }

    const roomTypes = await pgClient.query(
      `SELECT id, name, base_price FROM room_types WHERE hotel_id = $1`,
      [hotelId]
    );

    const recommendations: any[] = [];

    for (const rt of roomTypes.rows) {
      const basePrice = parseFloat(rt.base_price || 100);

      for (const dateStr of next30) {
        const dayOfWeek = new Date(dateStr).getDay();
        let recommendedRate = basePrice;

        for (const rule of rules.rows) {
          const adjValue = parseFloat(rule.adjustment_value);
          const applicableDays: number[] = rule.applicable_days || [];

          if (applicableDays.length > 0 && !applicableDays.includes(dayOfWeek)) continue;
          if (rule.room_type_id && rule.room_type_id !== rt.id) continue;
          if (rule.start_date && dateStr < new Date(rule.start_date).toISOString().slice(0,10)) continue;
          if (rule.end_date && dateStr > new Date(rule.end_date).toISOString().slice(0,10)) continue;

          switch (rule.adjustment_type) {
            case 'percentage_increase':
              recommendedRate += recommendedRate * (adjValue / 100);
              break;
            case 'percentage_decrease':
              recommendedRate -= recommendedRate * (adjValue / 100);
              break;
            case 'fixed_increase':
              recommendedRate += adjValue;
              break;
            case 'fixed_decrease':
              recommendedRate -= adjValue;
              break;
            case 'absolute_price':
              recommendedRate = adjValue;
              break;
          }
        }

        recommendedRate = Math.round(recommendedRate * 100) / 100;
        if (Math.abs(recommendedRate - basePrice) > 0.01) {
          recommendations.push({
            hotelId,
            roomTypeId: rt.id,
            recommendedDate: dateStr,
            currentRate: basePrice,
            recommendedRate,
            confidence: 75 + Math.random() * 20,
            reasoning: `Dynamic pricing adjustment based on ${rules.rows.length} active rules`,
            factors: rules.rows.map((r: any) => r.name),
          });
        }
      }
    }

    for (const rec of recommendations) {
      await pgClient.query(
        `INSERT INTO rate_recommendations (hotel_id, room_type_id, recommended_date, current_rate, recommended_rate, confidence, reasoning, factors)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
         ON CONFLICT DO NOTHING`,
        [rec.hotelId, rec.roomTypeId, rec.recommendedDate, rec.currentRate, rec.recommendedRate, rec.confidence, rec.reasoning, JSON.stringify(rec.factors)]
      );
    }

    return { success: true, recommendationsGenerated: recommendations.length };
  } finally {
    pgClient.release();
  }
}

export async function applyRateRecommendation(hotelId: string, recommendationId: string) {
  const pgClient = await db.getClient();
  try {
    await pgClient.query("SELECT set_config('app.current_hotel_id', $1::text, true)", [hotelId]);

    const rec = await pgClient.query(
      `SELECT * FROM rate_recommendations WHERE id = $1 AND hotel_id = $2`,
      [recommendationId, hotelId]
    );
    if (rec.rows.length === 0) throw new Error('Recommendation not found');

    const r = rec.rows[0];
    await pgClient.query(
      `UPDATE rate_recommendations SET is_applied = TRUE, applied_at = CURRENT_TIMESTAMP
       WHERE id = $1`,
      [recommendationId]
    );

    await pgClient.query(
      `UPDATE room_types SET base_price = $1 WHERE id = $2 AND hotel_id = $3`,
      [r.recommended_rate, r.room_type_id, hotelId]
    );

    return { success: true, message: 'Rate applied successfully' };
  } finally {
    pgClient.release();
  }
}

export async function getAvailableRoomsForDate(hotelId: string, dateStr: string) {
  const pgClient = await db.getClient();
  try {
    const total = await pgClient.query(
      'SELECT COUNT(*)::integer as count FROM rooms WHERE hotel_id = $1',
      [hotelId]
    );
    const booked = await pgClient.query(
      `SELECT COUNT(*)::integer as count FROM bookings
       WHERE hotel_id = $1 AND status NOT IN ('cancelled','pending')
         AND CAST($2 AS DATE) >= check_in AND CAST($2 AS DATE) < check_out`,
      [hotelId, dateStr]
    );
    const ooo = await pgClient.query(
      `SELECT COUNT(*)::integer as count FROM rooms
       WHERE hotel_id = $1 AND status = 'maintenance'`,
      [hotelId]
    );
    const totalCount = total.rows[0]?.count || 0;
    const bookedCount = booked.rows[0]?.count || 0;
    const oooCount = ooo.rows[0]?.count || 0;

    return {
      total: totalCount,
      booked: bookedCount,
      available: totalCount - bookedCount - oooCount,
      outOfOrder: oooCount,
      occupancyRate: totalCount > 0 ? (bookedCount / totalCount) * 100 : 0,
    };
  } finally {
    pgClient.release();
  }
}
