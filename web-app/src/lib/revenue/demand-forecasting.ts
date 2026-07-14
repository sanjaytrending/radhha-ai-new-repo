import { db } from '../db/client';
import { DemandForecast } from './types';

export async function predictDemand(
  hotelId: string,
  dateStr: string
): Promise<DemandForecast> {
  return db.tenantTransaction(hotelId, async (pgClient) => {
    const targetDate = new Date(dateStr);

    const existing = await pgClient.query(
      `SELECT * FROM demand_forecasts
       WHERE hotel_id = $1 AND date = CAST($2 AS DATE)`,
      [hotelId, dateStr]
    );
    if (existing.rows.length > 0) {
      const r = existing.rows[0];
      return {
        date: dateStr,
        demandLevel: 'medium',
        predictedOccupancy: parseFloat(r.predicted_occupancy),
        predictedAdr: parseFloat(r.predicted_adr),
        predictedRevpar: parseFloat(r.predicted_revpar),
        reasoning: '',
        factors: [],
      };
    }

    const totalRooms = await pgClient.query(
      'SELECT COUNT(*)::integer as count FROM rooms WHERE hotel_id = $1',
      [hotelId]
    );
    const totalRoomCount = totalRooms.rows[0]?.count || 1;

    const bookedForDate = await pgClient.query(
      `SELECT COUNT(*)::integer as count, COALESCE(AVG(b.total_amount), 0)::double precision as avg_amount
       FROM bookings b WHERE b.hotel_id = $1 AND b.status NOT IN ('cancelled', 'pending')
       AND CAST($2 AS DATE) >= b.check_in AND CAST($2 AS DATE) < b.check_out`,
      [hotelId, dateStr]
    );
    const booked = bookedForDate.rows[0]?.count || 0;
    const currentOccupancy = (booked / totalRoomCount) * 100;

    const historicalAvg = await pgClient.query(
      `SELECT COALESCE(AVG(occupancy_rate), 0)::double precision as avg_occ
       FROM revenue_metrics WHERE hotel_id = $1
       AND EXTRACT(DOW FROM date) = EXTRACT(DOW FROM CAST($2 AS DATE))
       AND date < CAST($2 AS DATE)`,
      [hotelId, dateStr]
    );

    const events = await pgClient.query(
      `SELECT name as factor_name, impact_multiplier, factor_type FROM demand_factors
       WHERE hotel_id = $1 AND CAST($2 AS DATE) BETWEEN start_date AND end_date`,
      [hotelId, dateStr]
    );

    const holidays = await pgClient.query(
      `SELECT name as factor_name FROM demand_factors
       WHERE hotel_id = $1 AND CAST($2 AS DATE) BETWEEN start_date AND end_date
       AND factor_type IN ('holiday', 'festival')`,
      [hotelId, dateStr]
    );

    const competitorRate = await pgClient.query(
      `SELECT COALESCE(AVG(cc.base_price), 0)::double precision as avg_rate
       FROM competitor_room_categories cc
       JOIN competitor_profiles cp ON cp.id = cc.competitor_profile_id
       WHERE cp.hotel_id = $1`,
      [hotelId]
    );

    const dayOfWeek = targetDate.getDay();
    const isWeekend = dayOfWeek === 0 || dayOfWeek === 6;
    const month = targetDate.getMonth();

    let demandScore = 50;
    const factors: string[] = [];

    demandScore += (currentOccupancy / 100) * 30;
    if (currentOccupancy > 30) factors.push(`Current occupancy: ${currentOccupancy.toFixed(0)}%`);

    if (events.rows.length > 0) {
      for (const e of events.rows) {
        const impact = parseFloat(e.impact_multiplier || 1) * 10;
        demandScore += impact;
        factors.push(`${e.factor_type}: ${e.factor_name} (multiplier: ${e.impact_multiplier})`);
      }
    }

    if (holidays.rows.length > 0) {
      demandScore += 15;
      factors.push(`Holiday/festival: ${holidays.rows.map(h => h.factor_name).join(', ')}`);
    }

    if (isWeekend) {
      demandScore += 10;
      factors.push('Weekend demand');
    }

    if (month >= 11 || month <= 1) {
      demandScore += 10;
      factors.push('Peak season (winter)');
    } else if (month >= 5 && month <= 8) {
      demandScore -= 10;
      factors.push('Off season (summer)');
    }

    const historicalOcc = parseFloat(historicalAvg.rows[0]?.avg_occ || 50);
    if (historicalOcc > 70) {
      demandScore += (historicalOcc - 70) * 0.3;
      factors.push('Historically high demand period');
    }

    if (parseFloat(competitorRate.rows[0]?.avg_rate || 0) > 0) {
      demandScore += 5;
      factors.push('Active competitor pricing detected');
    }

    const demandLevel: 'high' | 'medium' | 'low' =
      demandScore > 65 ? 'high' : demandScore > 35 ? 'medium' : 'low';

    const predictedOccupancy = Math.min(100, Math.max(10,
      currentOccupancy + (demandScore - 50) * 0.5
    ));

    const baseAdr = parseFloat(bookedForDate.rows[0]?.avg_amount || 0) || await getBaseAdr(hotelId);
    const adrMultiplier = demandLevel === 'high' ? 1.2 : demandLevel === 'low' ? 0.85 : 1.0;
    const predictedAdr = Math.round(baseAdr * adrMultiplier * 100) / 100;
    const predictedRevpar = Math.round((predictedAdr * predictedOccupancy / 100) * 100) / 100;

    let reasoning = `Demand is ${demandLevel} for ${targetDate.toLocaleDateString('en', { weekday: 'long', month: 'short', day: 'numeric' })}. `;
    if (demandLevel === 'high') {
      reasoning += `Strong demand driven by ${factors.slice(0, 3).join(', ')}. Recommend premium pricing.`;
    } else if (demandLevel === 'low') {
      reasoning += `Weaker demand due to ${factors.length > 0 ? factors.slice(0, 2).join(', ') : 'seasonal patterns'}. Consider promotional rates.`;
    } else {
      reasoning += `Balanced demand conditions. Standard pricing recommended.`;
    }

    await pgClient.query(
      `INSERT INTO demand_forecasts (hotel_id, date, predicted_occupancy, confidence_lower,
        confidence_upper, predicted_adr, predicted_revpar)
       VALUES ($1,$2,$3,$4,$5,$6,$7)
       ON CONFLICT (hotel_id, date) DO UPDATE SET
        predicted_occupancy = EXCLUDED.predicted_occupancy,
        predicted_adr = EXCLUDED.predicted_adr,
        predicted_revpar = EXCLUDED.predicted_revpar`,
      [
        hotelId, dateStr, predictedOccupancy.toFixed(2),
        Math.max(0, predictedOccupancy - 15).toFixed(2),
        Math.min(100, predictedOccupancy + 15).toFixed(2),
        predictedAdr.toFixed(2), predictedRevpar.toFixed(2)
      ]
    );

    return {
      date: dateStr,
      demandLevel,
      predictedOccupancy: Math.round(predictedOccupancy * 100) / 100,
      predictedAdr,
      predictedRevpar,
      reasoning,
      factors,
    };
  });
}

export async function forecastDemandRange(
  hotelId: string,
  days: number = 30
): Promise<DemandForecast[]> {
  const forecasts: DemandForecast[] = [];
  const today = new Date();

  for (let i = 0; i < days; i++) {
    const d = new Date(today);
    d.setDate(d.getDate() + i);
    const dateStr = d.toISOString().slice(0, 10);
    try {
      const f = await predictDemand(hotelId, dateStr);
      forecasts.push(f);
    } catch (err) {
      console.error(`[DemandForecast] Failed for ${dateStr}:`, err);
    }
  }

  return forecasts;
}

export async function addDemandFactor(hotelId: string, data: {
  date: string;
  factorType: string;
  factorName: string;
  impact: 'high' | 'medium' | 'low';
  description?: string;
  expectedOccupancyImpact?: number;
  expectedAdrImpact?: number;
}) {
  const res = await db.tenantQuery(hotelId,
    `INSERT INTO demand_factors (hotel_id, date, factor_type, factor_name, impact, description,
      expected_occupancy_impact, expected_adr_impact)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
     ON CONFLICT (hotel_id, date, factor_type, factor_name) DO UPDATE SET
      impact = EXCLUDED.impact, description = EXCLUDED.description,
      expected_occupancy_impact = EXCLUDED.expected_occupancy_impact,
      expected_adr_impact = EXCLUDED.expected_adr_impact
     RETURNING *`,
    [
      hotelId, data.date, data.factorType, data.factorName, data.impact,
      data.description || null, data.expectedOccupancyImpact || null,
      data.expectedAdrImpact || null
    ]
  );
  return res.rows[0];
}

async function getBaseAdr(hotelId: string): Promise<number> {
  const res = await db.tenantQuery(hotelId,
    `SELECT COALESCE(AVG(base_price), 100)::double precision as avg_price
     FROM room_types WHERE hotel_id = $1`,
    [hotelId]
  );
  return parseFloat(res.rows[0]?.avg_price || 100);
}
