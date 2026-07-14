import { db } from '../db/client';

export type ReportType = 'revenue' | 'occupancy' | 'adr' | 'revpar' | 'pickup' | 'forecast' | 'channel_revenue' | 'competitor_comparison' | 'dynamic_pricing' | 'ai_recommendations' | 'kpi_summary' | 'custom';
export type ReportFormat = 'csv' | 'xlsx' | 'pdf';

export async function generateReport(
  hotelId: string,
  reportType: ReportType,
  format: ReportFormat,
  startDate: string,
  endDate: string,
  userId?: string
): Promise<{ success: boolean; reportId: string; data: any[]; csvContent?: string }> {
  let data: any[] = [];

  switch (reportType) {
    case 'revenue':
      data = await getRevenueReportData(hotelId, startDate, endDate);
      break;
    case 'occupancy':
      data = await getOccupancyReportData(hotelId, startDate, endDate);
      break;
    case 'adr':
      data = await getADRReportData(hotelId, startDate, endDate);
      break;
    case 'revpar':
      data = await getRevPARReportData(hotelId, startDate, endDate);
      break;
    case 'pickup':
      data = await getPickupReportData(hotelId, startDate, endDate);
      break;
    case 'forecast':
      data = await getForecastReportData(hotelId, startDate, endDate);
      break;
    case 'channel_revenue':
      data = await getChannelRevenueReportData(hotelId, startDate, endDate);
      break;
    case 'competitor_comparison':
      data = await getCompetitorReportData(hotelId);
      break;
    case 'dynamic_pricing':
      data = await getDynamicPricingReportData(hotelId);
      break;
    case 'ai_recommendations':
      data = await getAIRecommendationsReportData(hotelId);
      break;
    case 'kpi_summary':
      data = await getKPISummaryData(hotelId, startDate, endDate);
      break;
    default:
      data = [];
  }

  let csvContent: string | undefined;
  if (format === 'csv') {
    csvContent = convertToCSV(data);
  }

  const res = await db.tenantQuery(hotelId,
    `INSERT INTO revenue_reports (hotel_id, report_type, report_format, date_from, date_to, created_by, data)
     VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`,
    [hotelId, reportType, format, startDate, endDate, userId || null, JSON.stringify({ recordCount: data.length })]
  );

  return {
    success: true,
    reportId: res.rows[0].id,
    data,
    csvContent,
  };
}

export async function scheduleReport(
  hotelId: string,
  userId: string,
  data: {
    reportType: ReportType;
    format: ReportFormat;
    frequency: 'daily' | 'weekly' | 'monthly' | 'quarterly' | 'yearly';
    recipients: string[];
    subject?: string;
    body?: string;
    parameters?: Record<string, any>;
  }
) {
  const nextRun = calculateNextRun(data.frequency);

  const pgArray = `{${data.recipients.join(',')}}`;
  const res = await db.tenantQuery(hotelId,
    `INSERT INTO scheduled_reports (hotel_id, report_type, report_format, frequency, recipients)
     VALUES ($1,$2,$3,$4,$5::text[]) RETURNING *`,
    [
      hotelId, data.reportType, data.format, data.frequency, pgArray
    ]
  );
  return res.rows[0];
}

export async function getScheduledReports(hotelId: string) {
  const res = await db.tenantQuery(hotelId,
    `SELECT * FROM scheduled_reports
     ORDER BY created_at ASC`,
    []
  );
  return res.rows;
}

export async function deleteScheduledReport(reportId: string, hotelId: string) {
  await db.tenantQuery(hotelId,
    'DELETE FROM scheduled_reports WHERE id = $1',
    [reportId]
  );
  return { success: true };
}

export async function getReportHistory(hotelId: string, limit: number = 20) {
  const res = await db.tenantQuery(hotelId,
    `SELECT * FROM revenue_reports
     ORDER BY created_at DESC LIMIT $1`,
    [limit]
  );
  return res.rows;
}

function convertToCSV(data: any[]): string {
  if (data.length === 0) return '';
  const headers = Object.keys(data[0]);
  const rows = data.map(row =>
    headers.map(h => {
      const val = row[h];
      const str = val === null || val === undefined ? '' : String(val);
      return str.includes(',') || str.includes('"') || str.includes('\n')
        ? `"${str.replace(/"/g, '""')}"`
        : str;
    }).join(',')
  );
  return [headers.join(','), ...rows].join('\n');
}

function calculateNextRun(frequency: string): string {
  const now = new Date();
  switch (frequency) {
    case 'daily':
      now.setDate(now.getDate() + 1);
      now.setHours(6, 0, 0, 0);
      break;
    case 'weekly':
      now.setDate(now.getDate() + (7 - now.getDay()));
      now.setHours(6, 0, 0, 0);
      break;
    case 'monthly':
      now.setMonth(now.getMonth() + 1);
      now.setDate(1);
      now.setHours(6, 0, 0, 0);
      break;
    case 'quarterly':
      now.setMonth(now.getMonth() + 3);
      now.setDate(1);
      now.setHours(6, 0, 0, 0);
      break;
    case 'yearly':
      now.setFullYear(now.getFullYear() + 1);
      now.setMonth(0, 1);
      now.setHours(6, 0, 0, 0);
      break;
  }
  return now.toISOString();
}

async function getRevenueReportData(hotelId: string, startDate: string, endDate: string) {
  const res = await db.tenantQuery(hotelId,
    `SELECT date, total_revenue, room_revenue, food_beverage_revenue,
            other_revenue, adr, revpar, occupancy_rate, occupancy_count
     FROM revenue_metrics
     WHERE date >= $1 AND date <= $2
     ORDER BY date ASC`,
    [startDate, endDate]
  );
  return res.rows.map(r => ({
    Date: r.date instanceof Date ? r.date.toISOString().slice(0, 10) : String(r.date),
    'Total Revenue': parseFloat(r.total_revenue),
    'Room Revenue': parseFloat(r.room_revenue),
    'F&B Revenue': parseFloat(r.food_beverage_revenue),
    'Other Revenue': parseFloat(r.other_revenue),
    ADR: parseFloat(r.adr),
    RevPAR: parseFloat(r.revpar),
    'Occupancy %': parseFloat(r.occupancy_rate),
    Bookings: parseInt(r.occupancy_count),
  }));
}

async function getOccupancyReportData(hotelId: string, startDate: string, endDate: string) {
  const res = await db.tenantQuery(hotelId,
    `SELECT rm.date, rm.occupancy_rate, rm.occupancy_count, rm.adr,
            (SELECT COUNT(*)::integer FROM rooms WHERE hotel_id = $1) as total_rooms
     FROM revenue_metrics rm
     WHERE rm.date >= $2 AND rm.date <= $3
     ORDER BY rm.date ASC`,
    [hotelId, startDate, endDate]
  );
  return res.rows.map(r => ({
    Date: r.date instanceof Date ? r.date.toISOString().slice(0, 10) : String(r.date),
    'Occupancy %': parseFloat(r.occupancy_rate),
    'Available Rooms': parseInt(r.total_rooms) - parseInt(r.occupancy_count),
    'Occupied Rooms': parseInt(r.occupancy_count),
    'Out of Order': 0,
    ADR: parseFloat(r.adr),
  }));
}

async function getADRReportData(hotelId: string, startDate: string, endDate: string) {
  const res = await db.tenantQuery(hotelId,
    `SELECT date, adr, revpar, total_revenue, occupancy_count
     FROM revenue_metrics
     WHERE date >= $1 AND date <= $2
     ORDER BY date ASC`,
    [startDate, endDate]
  );
  return res.rows.map(r => ({
    Date: r.date instanceof Date ? r.date.toISOString().slice(0, 10) : String(r.date),
    ADR: parseFloat(r.adr),
    RevPAR: parseFloat(r.revpar),
    Revenue: parseFloat(r.total_revenue),
    'Occupied Rooms': parseInt(r.occupancy_count),
  }));
}

async function getRevPARReportData(hotelId: string, startDate: string, endDate: string) {
  return getADRReportData(hotelId, startDate, endDate);
}

async function getPickupReportData(hotelId: string, startDate: string, endDate: string) {
  const res = await db.tenantQuery(hotelId,
    `SELECT date, rooms_picked_up, total_bookings, pickup_rate,
            pace_vs_last_year, pace_vs_last_month
     FROM pickup_analysis
     WHERE date >= $1 AND date <= $2
     ORDER BY date ASC`,
    [startDate, endDate]
  );
  return res.rows.map(r => ({
    Date: r.date instanceof Date ? r.date.toISOString().slice(0, 10) : String(r.date),
    'New Reservations': parseInt(r.rooms_picked_up),
    'Total Bookings': parseInt(r.total_bookings),
    'Pickup Rate': parseFloat(r.pickup_rate),
    'Pace vs Last Year %': r.pace_vs_last_year ? parseFloat(r.pace_vs_last_year) : null,
    'Pace vs Last Month %': r.pace_vs_last_month ? parseFloat(r.pace_vs_last_month) : null,
  }));
}

async function getForecastReportData(hotelId: string, startDate: string, endDate: string) {
  const res = await db.tenantQuery(hotelId,
    `SELECT date, predicted_occupancy, confidence_lower, confidence_upper,
            predicted_adr, predicted_revpar
     FROM demand_forecasts
     WHERE date >= $1 AND date <= $2
     ORDER BY date ASC`,
    [startDate, endDate]
  );
  return res.rows.map(r => ({
    Date: r.date instanceof Date ? r.date.toISOString().slice(0, 10) : String(r.date),
    'Predicted Occupancy %': parseFloat(r.predicted_occupancy),
    'Confidence Low': parseFloat(r.confidence_lower),
    'Confidence High': parseFloat(r.confidence_upper),
    'Predicted ADR': parseFloat(r.predicted_adr),
    'Predicted RevPAR': parseFloat(r.predicted_revpar),
  }));
}

async function getChannelRevenueReportData(hotelId: string, startDate: string, endDate: string) {
  const res = await db.tenantQuery(hotelId,
    `SELECT COALESCE(source, 'direct') as channel, COUNT(*)::integer as bookings,
            COALESCE(SUM(total_amount), 0)::double precision as revenue,
            COALESCE(AVG(total_amount), 0)::double precision as avg_rate
     FROM bookings WHERE status NOT IN ('cancelled', 'pending')
     AND created_at >= $1 AND created_at <= $2
     GROUP BY source ORDER BY revenue DESC`,
    [startDate, endDate]
  );
  return res.rows.map(r => ({
    Channel: r.channel,
    Bookings: parseInt(r.bookings),
    Revenue: parseFloat(r.revenue),
    'Avg Rate': parseFloat(r.avg_rate),
  }));
}

async function getCompetitorReportData(hotelId: string) {
  const res = await db.tenantQuery(hotelId,
    `SELECT cp.competitor_name, cp.star_rating, cp.location,
            crc.category_name, crc.base_price, crc.currency,
            rt.name as our_room_type, rt.base_price as our_rate
     FROM competitor_profiles cp
     JOIN competitor_room_categories crc ON crc.competitor_profile_id = cp.id
     LEFT JOIN room_types rt ON rt.id = crc.comparable_room_type_id
     WHERE cp.is_active = TRUE
     ORDER BY cp.competitor_name, crc.category_name`,
    []
  );
  return res.rows.map(r => ({
    Competitor: r.competitor_name,
    'Star Rating': r.star_rating ? parseFloat(r.star_rating) : null,
    Location: r.location || '',
    'Room Category': r.category_name,
    'Base Price': parseFloat(r.base_price),
    Currency: r.currency,
    'Our Room Type': r.our_room_type || '',
    'Our Rate': parseFloat(r.our_rate || 0),
  }));
}

async function getDynamicPricingReportData(hotelId: string) {
  const res = await db.tenantQuery(hotelId,
    `SELECT r.name, r.rule_type, r.adjustment_type, r.adjustment_value,
            r.priority, r.is_active, r.start_date, r.end_date,
            rt.name as room_type_name
     FROM dynamic_pricing_rules r
     LEFT JOIN room_types rt ON rt.id = r.room_type_id
     ORDER BY r.priority ASC`,
    []
  );
  return res.rows.map(r => ({
    Name: r.name,
    'Rule Type': r.rule_type,
    'Adjustment Type': r.adjustment_type,
    'Adjustment Value': parseFloat(r.adjustment_value),
    Priority: r.priority,
    Active: r.is_active ? 'Yes' : 'No',
    'Start Date': r.start_date ? (r.start_date instanceof Date ? r.start_date.toISOString().slice(0, 10) : String(r.start_date)) : '',
    'End Date': r.end_date ? (r.end_date instanceof Date ? r.end_date.toISOString().slice(0, 10) : String(r.end_date)) : '',
    'Room Type': r.room_type_name || 'All',
  }));
}

async function getAIRecommendationsReportData(hotelId: string) {
  const res = await db.tenantQuery(hotelId,
    `SELECT * FROM revenue_advisor_recommendations
     ORDER BY created_at DESC LIMIT 50`,
    []
  );
  return res.rows.map(r => ({
    Title: r.title,
    Type: r.recommendation_type,
    Description: r.description,
    'Expected Impact': parseFloat(r.expected_impact || 0),
    'Impact Type': r.impact_type || '',
    'Confidence': parseFloat(r.ai_confidence || 0),
    Priority: r.priority,
    Status: r.status,
    'Created At': r.created_at instanceof Date ? r.created_at.toISOString() : String(r.created_at),
  }));
}

async function getKPISummaryData(hotelId: string, startDate: string, endDate: string) {
  const res = await db.tenantQuery(hotelId,
    `SELECT
      COALESCE(AVG(adr), 0) as avg_adr,
      COALESCE(AVG(revpar), 0) as avg_revpar,
      COALESCE(AVG(occupancy_rate), 0) as avg_occupancy,
      COALESCE(SUM(total_revenue), 0) as total_revenue,
      COALESCE(SUM(occupancy_count), 0) as total_bookings
     FROM revenue_metrics
     WHERE date >= $1 AND date <= $2`,
    [startDate, endDate]
  );
  const r = res.rows[0];
  return [{
    Metric: 'ADR',
    Value: parseFloat(r.avg_adr).toFixed(2),
    Period: `${startDate} to ${endDate}`,
  }, {
    Metric: 'RevPAR',
    Value: parseFloat(r.avg_revpar).toFixed(2),
    Period: `${startDate} to ${endDate}`,
  }, {
    Metric: 'Occupancy %',
    Value: parseFloat(r.avg_occupancy).toFixed(2),
    Period: `${startDate} to ${endDate}`,
  }, {
    Metric: 'Total Revenue',
    Value: parseFloat(r.total_revenue).toFixed(2),
    Period: `${startDate} to ${endDate}`,
  }, {
    Metric: 'Total Bookings',
    Value: parseInt(r.total_bookings),
    Period: `${startDate} to ${endDate}`,
  }];
}
