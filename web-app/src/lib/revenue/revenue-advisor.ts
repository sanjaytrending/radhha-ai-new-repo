import { db } from '../db/client';
import { AIRevenueAdvice } from './types';
import { executeAIAgent } from '../ai/gateway';
import { getMarketAnalysis } from './competitor-pricing';
import { calculateOccupancyForecast } from './occupancy-forecast';
import { calculateRevenueKPIs } from './revenue-kpis';
import { getPickupTrend } from './pickup-analysis';
import { forecastDemandRange } from './demand-forecasting';

export async function generateRevenueAdvice(
  hotelId: string
): Promise<AIRevenueAdvice[]> {
  return db.tenantTransaction(hotelId, async (pgClient) => {
    const advice: AIRevenueAdvice[] = [];

    const roomTypes = await pgClient.query(
      'SELECT id, name, base_price FROM room_types WHERE hotel_id = $1',
      [hotelId]
    );

    const today = new Date().toISOString().slice(0, 10);
    const weekendDate = new Date();
    const dayOfWeek = weekendDate.getDay();
    const daysToWeekend = dayOfWeek <= 5 ? (5 - dayOfWeek) : (5 + 7 - dayOfWeek);
    weekendDate.setDate(weekendDate.getDate() + daysToWeekend);
    const weekendStr = weekendDate.toISOString().slice(0, 10);

    const occupancyForecast = await calculateOccupancyForecast(hotelId, 14);
    const kpis = await calculateRevenueKPIs(hotelId, 'monthly');
    const pickup = await getPickupTrend(hotelId, 7);
    const demandForecasts = await forecastDemandRange(hotelId, 7);

    for (const rt of roomTypes.rows) {
      const basePrice = parseFloat(rt.base_price);
      const weekendForecast = occupancyForecast.find(f => f.date === weekendStr);
      const roomDemand = demandForecasts.filter(f => f.predictedOccupancy > 0);

      const avgForecastOcc = occupancyForecast.length > 0
        ? occupancyForecast.reduce((a, f) => a + f.predictedOccupancy, 0) / occupancyForecast.length
        : 50;

      if (avgForecastOcc > 85 && basePrice > 0) {
        const suggestedRate = Math.round(basePrice * 1.18 * 100) / 100;
        const revenueImpact = (suggestedRate - basePrice) * (avgForecastOcc / 100);
        advice.push({
          id: '',
          title: `Rate Increase Opportunity: ${rt.name}`,
          description: `${rt.name} are projected to reach ${avgForecastOcc.toFixed(0)}% occupancy over the next 2 weeks. Consider increasing rates.`,
          reasoning: `High occupancy forecast of ${avgForecastOcc.toFixed(0)}% suggests strong demand. Current rate: ${basePrice}. Recommended: ${suggestedRate}.`,
          recommendationType: 'rate_change',
          expectedRevenueImpact: Math.round(revenueImpact * 100) / 100,
          expectedOccupancyImpact: -5,
          confidenceScore: 82,
          priority: 'high',
          suggestedRate,
          currentRate: basePrice,
          roomTypeId: rt.id,
          applicableDate: today,
        });
      }

      if (weekendForecast && weekendForecast.predictedOccupancy > 80) {
        const suggestedRate = Math.round(basePrice * 1.18 * 100) / 100;
        advice.push({
          id: '',
          title: `Weekend Premium: ${rt.name}`,
          description: `${rt.name} expected at ${weekendForecast.predictedOccupancy.toFixed(0)}% occupancy this weekend. Increasing rates by 18% could boost RevPAR.`,
          reasoning: `Weekend demand high at ${weekendForecast.predictedOccupancy.toFixed(0)}% forecast. Recommended rate increase from ${basePrice} to ${suggestedRate}.`,
          recommendationType: 'rate_change',
          expectedRevenueImpact: Math.round((suggestedRate - basePrice) * 100) / 100,
          expectedOccupancyImpact: -8,
          confidenceScore: 85,
          priority: 'high',
          suggestedRate,
          currentRate: basePrice,
          roomTypeId: rt.id,
          applicableDate: weekendStr,
        });
      }

      const pickupToday = pickup.daily.length > 0 ? pickup.daily[pickup.daily.length - 1] : null;
      if (pickupToday && pickupToday.netPickup > 10 && avgForecastOcc < 60) {
        advice.push({
          id: '',
          title: `Strong Pickup Trend: ${rt.name}`,
          description: `Net pickup of ${pickupToday.netPickup} rooms today suggests accelerating demand. Consider gradual rate increases.`,
          reasoning: `Pickup of ${pickupToday.netPickup} rooms indicates growing demand while current occupancy at ${avgForecastOcc.toFixed(0)}% leaves room for rate optimization.`,
          recommendationType: 'revenue_opportunity',
          expectedRevenueImpact: Math.round(basePrice * 0.1 * 100) / 100,
          expectedOccupancyImpact: 5,
          confidenceScore: 75,
          priority: 'medium',
          suggestedRate: null,
          currentRate: basePrice,
          roomTypeId: rt.id,
          applicableDate: today,
        });
      }

      if (avgForecastOcc < 30 && basePrice > 0) {
        const discountedRate = Math.round(basePrice * 0.85 * 100) / 100;
        advice.push({
          id: '',
          title: `Low Occupancy Alert: ${rt.name}`,
          description: `Low occupancy forecast (${avgForecastOcc.toFixed(0)}%) for ${rt.name}. Consider promotional pricing or packages.`,
          reasoning: `Occupancy at ${avgForecastOcc.toFixed(0)}% is below target. A 15% discount to ${discountedRate} could stimulate demand while maintaining profitability.`,
          recommendationType: 'promotion',
          expectedRevenueImpact: Math.round((discountedRate - basePrice) * (avgForecastOcc / 100 + 10) / 100) * 100,
          expectedOccupancyImpact: 15,
          confidenceScore: 78,
          priority: 'high',
          suggestedRate: discountedRate,
          currentRate: basePrice,
          roomTypeId: rt.id,
          applicableDate: today,
        });
      }
    }

    const highDemandDays = demandForecasts.filter(f => f.demandLevel === 'high');
    if (highDemandDays.length > 0) {
      const dates = highDemandDays.map(f => f.date);
      advice.push({
        id: '',
        title: 'Stop-Sell Recommendation',
        description: `Consider implementing stop-sell controls on ${dates.length} high-demand dates to maximize revenue from remaining inventory.`,
        reasoning: `${dates.length} high-demand days detected in the next week. Implement minimum stay restrictions to maximize revenue per available room.`,
        recommendationType: 'stop_sell',
        expectedRevenueImpact: Math.round(kpis.adr * 0.3 * 100) / 100,
        expectedOccupancyImpact: -10,
        confidenceScore: 80,
        priority: 'medium',
        suggestedRate: null,
        currentRate: null,
        roomTypeId: null,
        applicableDate: dates[0],
      });
    }

    const lowDemandPeriods = demandForecasts.filter(f => f.demandLevel === 'low');
    if (kpis.occupancy < 50 && lowDemandPeriods.length > 2) {
      advice.push({
        id: '',
        title: 'Minimum Stay Restriction Adjustment',
        description: 'Consider removing minimum stay requirements for the next week to capture last-minute bookings.',
        reasoning: `Current occupancy at ${kpis.occupancy.toFixed(0)}% with low demand forecast. Removing restrictions can help fill rooms.`,
        recommendationType: 'min_stay',
        expectedRevenueImpact: Math.round(kpis.adr * 5 * 100) / 100,
        expectedOccupancyImpact: 10,
        confidenceScore: 72,
        priority: 'medium',
        suggestedRate: null,
        currentRate: null,
        roomTypeId: null,
        applicableDate: today,
      });
    }

    if (kpis.cancellationRate > 20) {
      advice.push({
        id: '',
        title: 'Cancellation Rate Alert',
        description: `High cancellation rate (${kpis.cancellationRate.toFixed(0)}%) detected. Review cancellation policies and consider stricter enforcement.`,
        reasoning: `Cancellation rate of ${kpis.cancellationRate.toFixed(0)}% is above the 15% industry benchmark. Tightening policy could reduce revenue loss.`,
        recommendationType: 'revenue_opportunity',
        expectedRevenueImpact: Math.round(kpis.totalRevenue * 0.05 * 100) / 100,
        expectedOccupancyImpact: 3,
        confidenceScore: 68,
        priority: 'low',
        suggestedRate: null,
        currentRate: null,
        roomTypeId: null,
        applicableDate: today,
      });
    }

    for (const a of advice) {
      const dbRecType = a.recommendationType === 'rate_change' ? 'pricing'
      : a.recommendationType === 'revenue_opportunity' ? 'revenue'
      : a.recommendationType === 'stop_sell' ? 'inventory'
      : a.recommendationType === 'min_stay' ? 'inventory'
      : a.recommendationType;
      const impactType = a.recommendationType === 'rate_change' || a.recommendationType === 'revenue_opportunity'
        ? 'revenue' : a.recommendationType === 'promotion' ? 'occupancy' : 'revenue';
      const expectedImpact = Math.min(999.99, Math.max(-999.99, a.expectedRevenueImpact ?? a.expectedOccupancyImpact ?? 0));
      await pgClient.query(
        `INSERT INTO revenue_advisor_recommendations (
          hotel_id, recommendation_type, title, description, priority,
          expected_impact, impact_type, insights, ai_confidence
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
        [
          hotelId, dbRecType, a.title, a.description, a.priority,
          expectedImpact, impactType,
          JSON.stringify({ reasoning: a.reasoning, roomTypeId: a.roomTypeId,
            suggestedRate: a.suggestedRate, currentRate: a.currentRate,
            applicableDate: a.applicableDate }),
          Math.min(100, Math.max(0, a.confidenceScore))
        ]
      );
    }

    return advice;
  });
}

export async function getRevenueAdvisorAdvice(
  hotelId: string,
  status: string = 'active'
): Promise<AIRevenueAdvice[]> {
  const res = await db.tenantQuery(hotelId,
    `SELECT * FROM revenue_advisor_recommendations
     WHERE hotel_id = $1 AND status = $2
     ORDER BY
       CASE priority
         WHEN 'critical' THEN 0 WHEN 'high' THEN 1
         WHEN 'medium' THEN 2 WHEN 'low' THEN 3
       END, created_at DESC
     LIMIT 50`,
    [hotelId, status]
  );

  return res.rows.map((r: any) => {
    const insights = typeof r.insights === 'string' ? JSON.parse(r.insights) : (r.insights || {});
    return {
      id: r.id,
      title: r.title,
      description: r.description,
      reasoning: insights.reasoning || '',
      recommendationType: r.recommendation_type,
      expectedRevenueImpact: r.impact_type === 'revenue' ? parseFloat(r.expected_impact || 0) : 0,
      expectedOccupancyImpact: r.impact_type === 'occupancy' ? parseFloat(r.expected_impact || 0) : 0,
      confidenceScore: parseFloat(r.ai_confidence || 0),
      priority: r.priority,
      suggestedRate: insights.suggestedRate || null,
      currentRate: insights.currentRate || null,
      roomTypeId: insights.roomTypeId || null,
      applicableDate: insights.applicableDate || null,
    };
  });
}

export async function updateAdviceStatus(
  hotelId: string,
  adviceId: string,
  status: 'implemented' | 'dismissed' | 'expired'
) {
  const timeCol = status === 'implemented' ? 'implemented_at' : status === 'dismissed' ? 'dismissed_at' : 'implemented_at';
  const res = await db.tenantQuery(hotelId,
    `UPDATE revenue_advisor_recommendations SET status = $1, ${timeCol} = CURRENT_TIMESTAMP
     WHERE id = $2 AND hotel_id = $3 RETURNING *`,
    [status, adviceId, hotelId]
  );
  return res.rows[0];
}

export async function explainPricingDecision(
  hotelId: string,
  roomTypeId: string,
  dateStr: string
): Promise<string> {
  let kpis: any = null;
  let dayForecast: any = null;
  try {
    const hotel = await db.tenantQuery(hotelId, 'SELECT name FROM hotels WHERE id = $1', [hotelId]);
    const roomType = await db.query('SELECT name, base_price FROM room_types WHERE id = $1', [roomTypeId]);

    const forecast = await calculateOccupancyForecast(hotelId, 7);
    dayForecast = forecast.find(f => f.date === dateStr);
    kpis = await calculateRevenueKPIs(hotelId, 'monthly');

    const context = [
      `Hotel: ${hotel.rows[0]?.name || 'Unknown'}`,
      `Room Type: ${roomType.rows[0]?.name || 'Unknown'}`,
      `Base Price: ${parseFloat(roomType.rows[0]?.base_price || 0)}`,
      `Date: ${dateStr}`,
      `Forecast Occupancy: ${dayForecast?.predictedOccupancy.toFixed(1) || 'N/A'}%`,
      `Current ADR: ${kpis.adr}`,
      `Current RevPAR: ${kpis.revpar}`,
      `Current Occupancy: ${kpis.occupancy}%`,
    ].join('\n');

    const prompt = `You are a hotel revenue management AI expert. Explain the pricing decision for the following scenario:

${context}

Provide a concise, professional explanation (2-3 paragraphs) covering:
1. The current market conditions
2. Why the current price is set at this level
3. Any recommendations for adjustment
4. Expected revenue impact`;

    const config = await db.tenantQuery(hotelId,
      'SELECT model_config FROM hotels WHERE id = $1',
      [hotelId]
    );
    const modelConfig = config.rows[0]?.model_config || { provider: 'gemini', model: 'gemini-2.0-flash' };

    const response = await executeAIAgent(
      modelConfig.provider,
      modelConfig.model,
      process.env.GEMINI_API_KEY || process.env.OPENAI_API_KEY || '',
      [{ role: 'user', content: prompt }]
    );

    return response.text;
  } catch (err) {
    return `Based on current analysis: The property has ${kpis.occupancy.toFixed(0)}% occupancy with ADR of ${kpis.adr.toFixed(2)}. ${dayForecast ? `Forecast for ${dateStr} shows ${dayForecast.predictedOccupancy.toFixed(0)}% expected occupancy.` : ''}`;
  }
}
