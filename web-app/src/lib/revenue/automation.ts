import { db } from '../db/client';
import { calculateRevenueKPIs } from './revenue-kpis';
import { calculateDailyPickup } from './pickup-analysis';
import { predictDemand, forecastDemandRange } from './demand-forecasting';
import { generateBulkPricingRecommendations } from './dynamic-pricing';
import { generateRevenueAdvice } from './revenue-advisor';
import { refreshCompetitorPricing } from './competitor-pricing';
import { checkOccupancyThresholds, logRMSEvent } from './integrations';
import { generateReport } from './reports-export';

export async function hourlyPricingRecalculation(hotelId: string) {
  try {
    const recommendations = await generateBulkPricingRecommendations(hotelId, 7);
    await logRMSEvent(hotelId, 'pricing_rule_triggered', {
      action: 'hourly_recalculation',
      recommendationsGenerated: recommendations.length,
    }, 'info');
    return { success: true, recommendationsGenerated: recommendations.length };
  } catch (err: any) {
    await logRMSEvent(hotelId, 'pricing_rule_triggered', {
      action: 'hourly_recalculation',
      error: err.message,
    }, 'warning');
    throw err;
  }
}

export async function dailyOccupancyForecast(hotelId: string) {
  try {
    const today = new Date().toISOString().slice(0, 10);
    await predictDemand(hotelId, today);

    const forecasts = await forecastDemandRange(hotelId, 30);
    await logRMSEvent(hotelId, 'forecast_generated', {
      action: 'daily_forecast',
      forecastDays: forecasts.length,
    }, 'info');
    return { success: true, forecastDays: forecasts.length };
  } catch (err: any) {
    await logRMSEvent(hotelId, 'forecast_generated', {
      action: 'daily_forecast',
      error: err.message,
    }, 'warning');
    throw err;
  }
}

export async function dailyCompetitorRefresh(hotelId: string) {
  try {
    const result = await refreshCompetitorPricing(hotelId);
    return { success: true, profilesRefreshed: result.profilesRefreshed };
  } catch (err: any) {
    throw err;
  }
}

export async function dailyRevenueKPICalculation(hotelId: string) {
  try {
    const daily = await calculateRevenueKPIs(hotelId, 'daily');
    const weekly = await calculateRevenueKPIs(hotelId, 'weekly');
    const monthly = await calculateRevenueKPIs(hotelId, 'monthly');
    return { success: true, daily, weekly, monthly };
  } catch (err: any) {
    throw err;
  }
}

export async function dailyPickupCalculation(hotelId: string) {
  try {
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    const dateStr = yesterday.toISOString().slice(0, 10);

    const pickup = await calculateDailyPickup(hotelId, dateStr);
    return { success: true, pickup };
  } catch (err: any) {
    throw err;
  }
}

export async function dailyRecommendationGeneration(hotelId: string) {
  try {
    const advice = await generateRevenueAdvice(hotelId);
    await logRMSEvent(hotelId, 'recommendation_generated', {
      action: 'daily_recommendations',
      count: advice.length,
    }, 'info');
    return { success: true, recommendationsGenerated: advice.length };
  } catch (err: any) {
    await logRMSEvent(hotelId, 'recommendation_generated', {
      action: 'daily_recommendations',
      error: err.message,
    }, 'warning');
    throw err;
  }
}

export async function generateExecutiveReport(hotelId: string) {
  try {
    const endDate = new Date().toISOString().slice(0, 10);
    const startDate = new Date();
    startDate.setDate(startDate.getDate() - 30);
    const startStr = startDate.toISOString().slice(0, 10);

    const report = await generateReport(hotelId, 'kpi_summary', 'pdf', startStr, endDate);
    await logRMSEvent(hotelId, 'report_generated', {
      action: 'executive_report',
      reportId: report.reportId,
    }, 'info');
    return { success: true, reportId: report.reportId };
  } catch (err: any) {
    throw err;
  }
}

export async function checkOccupancyAlerts(hotelId: string) {
  try {
    await checkOccupancyThresholds(hotelId);
    return { success: true };
  } catch (err: any) {
    throw err;
  }
}

export async function detectFestivalsAndEvents(hotelId: string) {
  try {
    const today = new Date();
    const month = today.getMonth();
    const day = today.getDate();

    const events: Array<{ name: string; type: string; impact: 'high' | 'medium' | 'low'; month: number; day: number }> = [
      { name: 'New Year', type: 'festival', impact: 'high', month: 0, day: 1 },
      { name: 'Valentine\'s Week', type: 'event', impact: 'medium', month: 1, day: 14 },
      { name: 'Holi', type: 'festival', impact: 'high', month: 2, day: Math.random() > 0.5 ? 14 : 25 },
      { name: 'Easter Weekend', type: 'holiday', impact: 'high', month: 3, day: Math.random() > 0.5 ? 9 : 17 },
      { name: 'Summer Break', type: 'season', impact: 'medium', month: 4, day: 1 },
      { name: 'Independence Day', type: 'festival', impact: 'medium', month: 7, day: 15 },
      { name: 'Diwali', type: 'festival', impact: 'high', month: 9, day: Math.random() > 0.5 ? 20 : 31 },
      { name: 'Christmas', type: 'festival', impact: 'high', month: 11, day: 25 },
      { name: 'New Year Eve', type: 'festival', impact: 'high', month: 11, day: 31 },
    ];

    for (const event of events) {
      if (event.month === month) {
        const eventDate = new Date(today.getFullYear(), event.month, event.day);
        const dateStr = eventDate.toISOString().slice(0, 10);

        await db.tenantQuery(hotelId,
          `INSERT INTO demand_factors (hotel_id, factor_type, name, description, start_date, end_date,
            impact_multiplier, is_recurring)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
           ON CONFLICT (hotel_id, name, start_date) DO UPDATE SET
            description = EXCLUDED.description, impact_multiplier = EXCLUDED.impact_multiplier`,
          [
            hotelId, event.type, event.name,
            `${event.name} - ${event.impact} impact expected on hotel demand`,
            dateStr, dateStr,
            event.impact === 'high' ? 1.5 : event.impact === 'medium' ? 1.0 : 0.5,
            true
          ]
        );

        if (event.impact === 'high') {
          await logRMSEvent(hotelId, 'festival_detected', {
            festival: event.name,
            date: dateStr,
            impact: event.impact,
          }, 'info');
        }
      }
    }

    return { success: true, eventsChecked: events.length };
  } catch (err: any) {
    throw err;
  }
}

export async function runFullRMSWorkflow(hotelId: string) {
  const results: Record<string, any> = {};

  try {
    results.hourlyPricing = await hourlyPricingRecalculation(hotelId);
  } catch (e: any) { results.hourlyPricing = { error: e.message }; }

  try {
    results.occupancyForecast = await dailyOccupancyForecast(hotelId);
  } catch (e: any) { results.occupancyForecast = { error: e.message }; }

  try {
    results.competitorRefresh = await dailyCompetitorRefresh(hotelId);
  } catch (e: any) { results.competitorRefresh = { error: e.message }; }

  try {
    results.kpiCalculation = await dailyRevenueKPICalculation(hotelId);
  } catch (e: any) { results.kpiCalculation = { error: e.message }; }

  try {
    results.pickupCalculation = await dailyPickupCalculation(hotelId);
  } catch (e: any) { results.pickupCalculation = { error: e.message }; }

  try {
    results.recommendations = await dailyRecommendationGeneration(hotelId);
  } catch (e: any) { results.recommendations = { error: e.message }; }

  try {
    results.occupancyAlerts = await checkOccupancyAlerts(hotelId);
  } catch (e: any) { results.occupancyAlerts = { error: e.message }; }

  try {
    results.festivalDetection = await detectFestivalsAndEvents(hotelId);
  } catch (e: any) { results.festivalDetection = { error: e.message }; }

  return { success: true, results };
}
