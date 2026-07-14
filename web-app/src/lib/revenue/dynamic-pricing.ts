import { db } from '../db/client';
import { z } from 'zod';

export const PricingInputSchema = z.object({
  occupancy: z.number().min(0).max(100),
  remainingInventory: z.number().min(0),
  bookingPace: z.number(),
  pickupTrend: z.number(),
  adr: z.number().min(0),
  revpar: z.number().min(0),
  lengthOfStay: z.number().min(1),
  leadTime: z.number().min(0),
  cancellationTrend: z.number().min(0).max(100),
  competitorAvgRate: z.number().min(0),
  historicalDemand: z.enum(['very_low', 'low', 'medium', 'high', 'very_high']),
  seasonalFactor: z.number(),
  dayOfWeek: z.number().min(0).max(6),
  weekendDemand: z.boolean(),
  roomCategory: z.string(),
  guestSegment: z.string(),
  corporateContract: z.boolean(),
  otaCommission: z.number().min(0),
  loyaltyDiscount: z.number().min(0),
});

export interface PriceRecommendation {
  roomTypeId: string;
  roomTypeName: string;
  date: string;
  currentRate: number;
  recommendedRate: number;
  confidenceScore: number;
  expectedRevenueIncrease: number;
  occupancyImpact: number;
  reasoningSummary: string;
  factors: PricingFactor[];
}

export interface PricingFactor {
  name: string;
  impact: number;
  direction: 'up' | 'down' | 'neutral';
  description: string;
}

export async function calculateDynamicPrice(
  hotelId: string,
  roomTypeId: string,
  dateStr: string
): Promise<PriceRecommendation> {
  return db.tenantTransaction(hotelId, async (pgClient) => {
    const roomType = await pgClient.query(
      'SELECT id, name, base_price FROM room_types WHERE id = $1 AND hotel_id = $2',
      [roomTypeId, hotelId]
    );
    if (roomType.rows.length === 0) throw new Error('Room type not found');
    const rt = roomType.rows[0];
    const basePrice = parseFloat(rt.base_price);
    const currentDate = new Date(dateStr);

    const totalRooms = await pgClient.query(
      'SELECT COUNT(*)::integer as count FROM rooms WHERE hotel_id = $1',
      [hotelId]
    );
    const totalRoomCount = totalRooms.rows[0]?.count || 1;

    const bookings = await pgClient.query(
      `SELECT id, total_amount::double precision, check_in, check_out, source, status
       FROM bookings WHERE hotel_id = $1 AND status NOT IN ('cancelled', 'pending')
       AND CAST($2 AS DATE) >= check_in AND CAST($2 AS DATE) < check_out`,
      [hotelId, dateStr]
    );
    const occupied = bookings.rowCount || 0;
    const occupancy = (occupied / totalRoomCount) * 100;

    const bookingPaceRes = await pgClient.query(
      `SELECT COUNT(*)::integer as count FROM bookings
       WHERE hotel_id = $1 AND status NOT IN ('cancelled', 'pending')
       AND created_at::date = CAST($2 AS DATE)`,
      [hotelId, dateStr]
    );
    const bookingPace = bookingPaceRes.rows[0]?.count || 0;

    const pickupRes = await pickupForDate(hotelId, dateStr);
    const pickupTrend = pickupRes.netPickup;

    let revenue = 0;
    for (const b of bookings.rows) {
      const ci = new Date(b.check_in);
      const co = new Date(b.check_out);
      const nights = Math.max(1, Math.ceil((co.getTime() - ci.getTime()) / 86400000));
      revenue += b.total_amount / nights;
    }
    const adr = occupied > 0 ? revenue / occupied : basePrice;
    const revpar = revenue / totalRoomCount;

    const leadTimeRes = await pgClient.query(
      `SELECT COALESCE(AVG(EXTRACT(EPOCH FROM (created_at - check_in)) / 86400), 0)::double precision as avg_lead
       FROM bookings WHERE hotel_id = $1 AND CAST($2 AS DATE) >= check_in AND CAST($2 AS DATE) < check_out`,
      [hotelId, dateStr]
    );
    const leadTime = parseFloat(leadTimeRes.rows[0]?.avg_lead || 0);

    const losRes = await pgClient.query(
      `SELECT COALESCE(AVG(check_out - check_in), 0)::double precision as avg_los
       FROM bookings WHERE hotel_id = $1 AND status NOT IN ('cancelled', 'pending')
       AND CAST($2 AS DATE) >= check_in AND CAST($2 AS DATE) < check_out`,
      [hotelId, dateStr]
    );
    const avgLos = parseFloat(losRes.rows[0]?.avg_los || 1);

    const cancelledRes = await pgClient.query(
      `SELECT COUNT(*)::integer as count FROM bookings
       WHERE hotel_id = $1 AND status = 'cancelled' AND created_at::date = CAST($2 AS DATE)`,
      [hotelId, dateStr]
    );
    const totalCreatedRes = await pgClient.query(
      `SELECT COUNT(*)::integer as count FROM bookings
       WHERE hotel_id = $1 AND created_at::date = CAST($2 AS DATE)`,
      [hotelId, dateStr]
    );
    const totalCreated = totalCreatedRes.rows[0]?.count || 1;
    const cancelledCount = cancelledRes.rows[0]?.count || 0;
    const cancellationTrend = (cancelledCount / totalCreated) * 100;

    const competitorRes = await pgClient.query(
      `SELECT AVG(price)::double precision as avg_rate
       FROM competitor_pricing WHERE hotel_id = $1
       AND date >= CAST($2 AS DATE) - INTERVAL '7 days'`,
      [hotelId, dateStr]
    );
    const competitorAvgRate = parseFloat(competitorRes.rows[0]?.avg_rate || 0);

    const demandForecast = await pgClient.query(
      `SELECT predicted_occupancy FROM demand_forecasts
       WHERE hotel_id = $1 AND date = CAST($2 AS DATE)`,
      [hotelId, dateStr]
    );
    const historicalDemand = demandForecast.rows[0]
      ? (parseFloat(demandForecast.rows[0].predicted_occupancy) > 70 ? 'high' :
         parseFloat(demandForecast.rows[0].predicted_occupancy) > 50 ? 'medium' : 'low')
      : 'medium';

    const dayOfWeek = currentDate.getDay();
    const isWeekend = dayOfWeek === 0 || dayOfWeek === 6;

    const seasonalFactor = calculateSeasonalFactor(currentDate);

    const activeRules = await pgClient.query(
      `SELECT * FROM dynamic_pricing_rules
       WHERE hotel_id = $1 AND is_active = TRUE ORDER BY priority ASC`,
      [hotelId]
    );

    let recommendedRate = basePrice;
    const factors: PricingFactor[] = [];

    factors.push({ name: 'Current Occupancy', impact: occupancy, direction: occupancy > 70 ? 'up' : occupancy < 30 ? 'down' : 'neutral', description: `${occupancy.toFixed(1)}% occupied` });
    factors.push({ name: 'Booking Pace', impact: bookingPace, direction: bookingPace > 5 ? 'up' : bookingPace < 2 ? 'down' : 'neutral', description: `${bookingPace} bookings today` });

    if (isWeekend) {
      factors.push({ name: 'Weekend Demand', impact: 15, direction: 'up', description: 'Weekend premium' });
    }

    if (competitorAvgRate > 0) {
      const rateDiff = ((competitorAvgRate - basePrice) / basePrice) * 100;
      factors.push({ name: 'Competitor Pricing', impact: rateDiff, direction: rateDiff > 5 ? 'up' : rateDiff < -5 ? 'down' : 'neutral', description: `Market avg: ${competitorAvgRate.toFixed(2)}` });
    }

    factors.push({ name: 'Historical Demand', impact: 0, direction: 'neutral', description: `Historical level: ${historicalDemand}` });
    factors.push({ name: 'Day of Week', impact: 0, direction: isWeekend ? 'up' : 'neutral', description: currentDate.toLocaleDateString('en', { weekday: 'long' }) });

    let totalAdjustment = 0;
    if (occupancy > 90) totalAdjustment += 25;
    else if (occupancy > 80) totalAdjustment += 15;
    else if (occupancy > 70) totalAdjustment += 10;
    else if (occupancy > 60) totalAdjustment += 5;
    else if (occupancy < 30) totalAdjustment -= 15;
    else if (occupancy < 40) totalAdjustment -= 10;
    else if (occupancy < 50) totalAdjustment -= 5;

    if (bookingPace > 10) totalAdjustment += 10;
    else if (bookingPace > 5) totalAdjustment += 5;
    else if (bookingPace < 2) totalAdjustment -= 5;

    if (isWeekend) totalAdjustment += 10;
    if (cancellationTrend > 20) totalAdjustment -= 5;
    if (competitorAvgRate > 0 && competitorAvgRate > basePrice * 1.1) totalAdjustment += 10;

    if (historicalDemand === 'high') totalAdjustment += 10;
    if (historicalDemand === 'low') totalAdjustment -= 10;

    for (const rule of activeRules.rows) {
      const adjValue = parseFloat(rule.adjustment_value);
      if (rule.room_type_id && rule.room_type_id !== roomTypeId) continue;

      switch (rule.adjustment_type) {
        case 'percentage': totalAdjustment += adjValue; break;
        case 'fixed': totalAdjustment += (adjValue / basePrice) * 100; break;
        case 'dynamic': totalAdjustment += adjValue * 0.5; break;
      }
    }

    recommendedRate += recommendedRate * (totalAdjustment / 100);
    recommendedRate = Math.max(basePrice * 0.5, Math.min(basePrice * 3, Math.round(recommendedRate * 100) / 100));

    const confidenceScore = Math.min(98, 65 + (occupancy > 0 ? 10 : 0) + (competitorAvgRate > 0 ? 10 : 0) + (historicalDemand !== 'medium' ? 5 : 0));
    const revenueImpact = ((recommendedRate - basePrice) / basePrice) * 100;
    const occupancyImpact = revenueImpact > 0 ? Math.max(-15, -(revenueImpact * 0.3)) : Math.min(15, Math.abs(revenueImpact) * 0.3);

    const reasoningParts = factors.filter(f => f.direction !== 'neutral').map(f => f.description);
    const reasoningSummary = reasoningParts.length > 0
      ? `Price adjusted by ${totalAdjustment > 0 ? '+' : ''}${totalAdjustment.toFixed(0)}% based on: ${reasoningParts.join(', ')}.`
      : `Standard pricing applied for ${currentDate.toLocaleDateString('en', { weekday: 'long', month: 'short', day: 'numeric' })}.`;

    return {
      roomTypeId,
      roomTypeName: rt.name,
      date: dateStr,
      currentRate: basePrice,
      recommendedRate,
      confidenceScore,
      expectedRevenueIncrease: revenueImpact,
      occupancyImpact,
      reasoningSummary,
      factors,
    };
  });
}

export async function generateBulkPricingRecommendations(
  hotelId: string,
  days: number = 30
): Promise<PriceRecommendation[]> {
  const roomTypes = await db.tenantQuery(hotelId,
    'SELECT id, name FROM room_types WHERE hotel_id = $1',
    [hotelId]
  );

  const recommendations: PriceRecommendation[] = [];
  const today = new Date();

  for (const rt of roomTypes.rows) {
    for (let i = 0; i < days; i++) {
      const d = new Date(today);
      d.setDate(d.getDate() + i);
      const dateStr = d.toISOString().slice(0, 10);
      try {
        const rec = await calculateDynamicPrice(hotelId, rt.id, dateStr);
        recommendations.push(rec);
      } catch (err) {
        console.error(`[DynamicPricing] Failed for ${rt.name} on ${dateStr}:`, err);
      }
    }
  }

  return recommendations;
}

function calculateSeasonalFactor(date: Date): number {
  const month = date.getMonth();
  if (month >= 11 || month <= 1) return 1.2;
  if (month >= 5 && month <= 8) return 0.8;
  return 1.0;
}

async function pickupForDate(hotelId: string, dateStr: string) {
  const res = await db.tenantQuery(hotelId,
    `SELECT COALESCE(rooms_picked_up, 0)::integer as newRes,
            COALESCE(total_bookings, 0)::integer as totalBk
     FROM pickup_analysis WHERE hotel_id = $1 AND date = CAST($2 AS DATE)`,
    [hotelId, dateStr]
  );
  const r = res.rows[0];
  const newRes = parseInt(r?.newres || 0);
  return {
    newReservations: newRes,
    cancellations: 0,
    netPickup: newRes,
  };
}
