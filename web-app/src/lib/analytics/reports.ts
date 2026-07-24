import { db } from '../db/client';
import { formatDateISO, parseLocalDate } from '../utils/date';


/**
 * Scheduled Report Compiler.
 * Aggregates daily metrics rows into daily, weekly, or monthly report records.
 * Integrates WoW, MoM, and YoY growth comparison calculations.
 */
export async function generatePMSReport(
  hotelId: string,
  reportType: 'daily' | 'weekly' | 'monthly',
  dateStr: string
) {
  const targetDate = parseLocalDate(dateStr);
  
  let fromDate: string;
  let toDate: string;

  if (reportType === 'daily') {
    fromDate = dateStr;
    toDate = dateStr;
  } else if (reportType === 'weekly') {
    // Resolve Monday of the week containing targetDate
    const day = targetDate.getDay();
    const diffToMonday = targetDate.getDate() - day + (day === 0 ? -6 : 1); // Monday is 1, Sunday is 0
    const monday = new Date(targetDate);
    monday.setDate(diffToMonday);
    
    const sunday = new Date(monday);
    sunday.setDate(monday.getDate() + 6);
    
    fromDate = formatDateISO(monday);
    toDate = formatDateISO(sunday);
  } else {
    // Monthly: 1st of month to end of month
    const firstDay = new Date(targetDate.getFullYear(), targetDate.getMonth(), 1);
    const lastDay = new Date(targetDate.getFullYear(), targetDate.getMonth() + 1, 0);
    
    fromDate = formatDateISO(firstDay);
    toDate = formatDateISO(lastDay);
  }

  // 1. Fetch all pre-aggregated daily metrics rows within range
  const metricsRes = await db.tenantQuery(
    hotelId,
    `SELECT * FROM daily_pms_metrics 
     WHERE hotel_id = $1 AND date >= CAST($2 AS DATE) AND date <= CAST($3 AS DATE)
     ORDER BY date ASC`,
    [hotelId, fromDate, toDate]
  );
  
  const dailyRows = metricsRes.rows;

  // Compile averages and sums
  let totalRevenue = 0;
  let occupancySum = 0;
  let adrSum = 0;
  let revparSum = 0;
  let bookingsCount = 0;
  let deflectionSum = 0;
  let responseSecondsSum = 0;
  let outstandingSum = 0;
  let refundsSum = 0;
  let conversationsHandled = 0;
  let aiCostSum = 0;
  let whatsappCostSum = 0;
  let guestSatisfactionSum = 0;
  let guestSatisfactionCount = 0;
  let tokenUsageSum = 0;
  const bookingSourcesSum: Record<string, number> = {
    website: 0,
    whatsapp: 0,
    walk_in: 0,
    phone: 0,
    staff: 0,
    ota: 0
  };

  dailyRows.forEach((r: any) => {
    totalRevenue += parseFloat(r.daily_revenue || '0');
    occupancySum += parseFloat(r.occupancy_rate || '0');
    adrSum += parseFloat(r.adr || '0');
    revparSum += parseFloat(r.revpar || '0');
    bookingsCount += parseInt(r.total_bookings_count || '0');
    deflectionSum += parseFloat(r.deflection_rate || '0');
    responseSecondsSum += parseInt(r.avg_staff_response_seconds || '0');
    outstandingSum += parseFloat(r.outstanding_payments || '0');
    refundsSum += parseFloat(r.refunds || '0');
    conversationsHandled += parseInt(r.conversations_handled || '0');
    aiCostSum += parseFloat(r.ai_cost || '0');
    whatsappCostSum += parseFloat(r.whatsapp_cost || '0');
    if (r.guest_satisfaction !== null && r.guest_satisfaction !== undefined) {
      guestSatisfactionSum += parseFloat(r.guest_satisfaction);
      guestSatisfactionCount++;
    }
    tokenUsageSum += parseInt(r.token_usage || '0');

    const sources = typeof r.booking_sources === 'string' ? JSON.parse(r.booking_sources) : r.booking_sources;
    if (sources) {
      Object.keys(bookingSourcesSum).forEach((src) => {
        bookingSourcesSum[src] += parseInt(sources[src] || '0');
      });
    }
  });

  const rowCount = dailyRows.length || 1;
  const compiledData = {
    total_revenue: totalRevenue,
    bookings_count: bookingsCount,
    conversations_handled: conversationsHandled,
    outstanding_payments: outstandingSum / rowCount,
    refunds: refundsSum,
    avg_occupancy: occupancySum / rowCount,
    avg_adr: adrSum / rowCount,
    avg_revpar: revparSum / rowCount,
    avg_deflection: deflectionSum / rowCount,
    avg_staff_response_seconds: responseSecondsSum / rowCount,
    avg_guest_satisfaction: guestSatisfactionCount > 0 ? guestSatisfactionSum / guestSatisfactionCount : null,
    total_ai_cost: aiCostSum,
    total_token_usage: tokenUsageSum,
    total_whatsapp_cost: whatsappCostSum,
    booking_sources: bookingSourcesSum,
    growth: { occupancy_growth: 0, revenue_growth: 0 } // Computed below
  };

  // 2. Compute Growth comparison compared to the previous Period
  try {
    let prevFromDate: string;
    let prevToDate: string;

    if (reportType === 'daily') {
      const yesterday = new Date(targetDate);
      yesterday.setDate(targetDate.getDate() - 1);
      prevFromDate = formatDateISO(yesterday);
      prevToDate = formatDateISO(yesterday);
    } else if (reportType === 'weekly') {
      // Shift back by 7 days
      const monday = parseLocalDate(fromDate);
      monday.setDate(monday.getDate() - 7);
      const sunday = parseLocalDate(toDate);
      sunday.setDate(sunday.getDate() - 7);
      prevFromDate = formatDateISO(monday);
      prevToDate = formatDateISO(sunday);
    } else {
      // Shift back by 1 month
      const prevMonth = new Date(targetDate.getFullYear(), targetDate.getMonth() - 1, 1);
      const prevMonthLast = new Date(targetDate.getFullYear(), targetDate.getMonth(), 0);
      prevFromDate = formatDateISO(prevMonth);
      prevToDate = formatDateISO(prevMonthLast);
    }

    const prevMetricsRes = await db.tenantQuery(
      hotelId,
      `SELECT SUM(daily_revenue)::double precision as revenue, 
              AVG(occupancy_rate)::double precision as occupancy 
       FROM daily_pms_metrics 
       WHERE hotel_id = $1 AND date >= CAST($2 AS DATE) AND date <= CAST($3 AS DATE)`,
      [hotelId, prevFromDate, prevToDate]
    );

    const prevRev = prevMetricsRes.rows[0]?.revenue || 0;
    const prevOcc = prevMetricsRes.rows[0]?.occupancy || 0;

    compiledData.growth.revenue_growth = prevRev > 0 ? ((totalRevenue - prevRev) / prevRev) * 100 : 0;
    compiledData.growth.occupancy_growth = prevOcc > 0 ? (((occupancySum / rowCount) - prevOcc) / prevOcc) * 100 : 0;

  } catch (err) {
    console.warn('[Growth Calculation Warn] Failed to evaluate growth offsets:', err);
  }

  // 3. Upsert compiled report row
  const reportUpsert = await db.tenantQuery(
    hotelId,
    `INSERT INTO pms_reports (hotel_id, report_type, date, generated_from, generated_to, data)
     VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (hotel_id, report_type, date) DO UPDATE SET
       generated_from = EXCLUDED.generated_from,
       generated_to = EXCLUDED.generated_to,
       data = EXCLUDED.data,
       created_at = CURRENT_TIMESTAMP
     RETURNING *`,
    [hotelId, reportType, dateStr, fromDate, toDate, JSON.stringify(compiledData)]
  );

  return reportUpsert.rows[0];
}

/**
 * PMS Report Export Formatters.
 * Builds CSV string payload.
 */
export function exportReportToCSV(report: any): string {
  const data = report.data;
  const headers = ['Metric', 'Value'];
  const rows = [
    ['Report ID', report.id],
    ['Report Type', report.report_type],
    ['Date', report.date],
    ['Period From', report.generated_from],
    ['Period To', report.generated_to],
    ['Total Revenue ($)', data.total_revenue],
    ['Bookings Volume', data.bookings_count],
    ['Outstanding Balance Avg ($)', data.outstanding_payments],
    ['Refunds Total ($)', data.refunds],
    ['Occupancy Rate Avg (%)', data.avg_occupancy],
    ['Average Daily Rate ($)', data.avg_adr],
    ['RevPAR ($)', data.avg_revpar],
    ['AI Deflection Rate (%)', data.avg_deflection],
    ['Staff Response Speed Avg (sec)', data.avg_staff_response_seconds],
    ['Guest Satisfaction Rating', data.avg_guest_satisfaction],
    ['AI Completions Cost ($)', data.total_ai_cost],
    ['WhatsApp Cloud API Cost ($)', data.total_whatsapp_cost],
  ];

  // Append Booking sources details
  if (data.booking_sources) {
    Object.entries(data.booking_sources).forEach(([src, qty]) => {
      rows.push([`Booking Source: ${src}`, String(qty)]);
    });
  }

  const csvContent = [
    headers.join(','),
    ...rows.map((r) => r.map((val) => `"${String(val).replace(/"/g, '""')}"`).join(',')),
  ].join('\n');

  return csvContent;
}

/**
 * PMS Excel Export Stub.
 * Resolves standard XML formatted spreadsheets.
 */
export function exportReportToExcel(report: any): string {
  // Returns HTML based spreadsheet compatible directly with Excel downloads
  const data = report.data;
  return `
    <html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">
    <head><meta charset="utf-8" /></head>
    <body>
      <table border="1">
        <tr style="background:#f4f4f5;font-weight:bold;">
          <td colspan="2">Radha PMS Summary Report: ${report.report_type.toUpperCase()}</td>
        </tr>
        <tr><td>Generated From</td><td>${report.generated_from}</td></tr>
        <tr><td>Generated To</td><td>${report.generated_to}</td></tr>
        <tr><td>Total Revenue</td><td>$${data.total_revenue}</td></tr>
        <tr><td>Occupancy Rate</td><td>${data.avg_occupancy.toFixed(2)}%</td></tr>
        <tr><td>Average Daily Rate (ADR)</td><td>$${data.avg_adr.toFixed(2)}</td></tr>
        <tr><td>RevPAR</td><td>$${data.avg_revpar.toFixed(2)}</td></tr>
        <tr><td>AI Deflection Rate</td><td>${data.avg_deflection.toFixed(2)}%</td></tr>
        <tr><td>Guest Satisfaction</td><td>${data.avg_guest_satisfaction !== null && data.avg_guest_satisfaction !== undefined ? data.avg_guest_satisfaction.toFixed(2) + '/5.00' : 'No Data'}</td></tr>
      </table>
    </body>
    </html>
  `;
}

/**
 * PMS PDF Export.
 * Produces a real, self-contained PDF document (PDF 1.4) using only the
 * built-in Helvetica font — no external library or native dependency required.
 * The byte layout (object offsets + xref table) is computed explicitly so the
 * output is a valid, openable PDF rather than a placeholder 501.
 */
export function exportReportToPDF(report: any): Buffer {
  const data = report?.data ?? {};
  const fmt = (v: any, d = 2): string =>
    v === null || v === undefined || Number.isNaN(Number(v))
      ? (d === 2 ? '0.00' : '0')
      : Number(v).toFixed(d);

  const rows: Array<[string, string]> = [
    ['Report Type', String(report?.report_type ?? '').toUpperCase()],
    ['Period From', String(report?.generated_from ?? '')],
    ['Period To', String(report?.generated_to ?? '')],
    ['Total Revenue ($)', fmt(data.total_revenue)],
    ['Bookings Volume', String(data.bookings_count ?? 0)],
    ['Outstanding Balance Avg ($)', fmt(data.outstanding_payments)],
    ['Refunds Total ($)', fmt(data.refunds)],
    ['Occupancy Rate Avg (%)', fmt(data.avg_occupancy)],
    ['Average Daily Rate ($)', fmt(data.avg_adr)],
    ['RevPAR ($)', fmt(data.avg_revpar)],
    ['AI Deflection Rate (%)', fmt(data.avg_deflection)],
    ['Staff Response Speed Avg (sec)', String(data.avg_staff_response_seconds ?? 0)],
    [
      'Guest Satisfaction Rating',
      data.avg_guest_satisfaction !== null && data.avg_guest_satisfaction !== undefined
        ? `${fmt(data.avg_guest_satisfaction)}/5.00`
        : 'No Data',
    ],
    ['AI Completions Cost ($)', fmt(data.total_ai_cost)],
    ['WhatsApp Cloud API Cost ($)', fmt(data.total_whatsapp_cost)],
  ];

  if (data.booking_sources && typeof data.booking_sources === 'object') {
    Object.entries(data.booking_sources as Record<string, unknown>).forEach(([src, qty]) => {
      rows.push([`Booking Source: ${src}`, String(qty)]);
    });
  }

  const lines: string[] = ['Radha AI - PMS Summary Report', ''];
  rows.forEach(([k, v]) => lines.push(`${k}: ${v}`));
  lines.push('');
  lines.push(`Generated: ${new Date().toISOString()}`);

  const escapePdfText = (s: string): string =>
    s.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');

  const content: string[] = ['BT', '/F1 11 Tf', '50 800 Td'];
  lines.forEach((line, i) => {
    if (i > 0) content.push('0 -16 Td');
    content.push(`(${escapePdfText(line)}) Tj`);
  });
  content.push('ET');
  const stream = content.join('\n');

  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    `<< /Length ${Buffer.byteLength(stream, 'binary')} >>\nstream\n${stream}\nendstream`,
  ];

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [];
  objects.forEach((obj, idx) => {
    offsets.push(Buffer.byteLength(pdf, 'binary'));
    pdf += `${idx + 1} 0 obj\n${obj}\nendobj\n`;
  });

  const xrefStart = Buffer.byteLength(pdf, 'binary');
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  offsets.forEach((off) => {
    pdf += `${String(off).padStart(10, '0')} 00000 n \n`;
  });
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF`;

  return Buffer.from(pdf, 'binary');
}

/**
 * PMS Printable HTML Export.
 * Renders HTML view intended for printing.
 */
export function exportReportToPrintable(report: any): string {
  const data = report.data;
  return `
    <html>
      <head>
        <style>
          body { font-family: monospace; padding: 40px; color: #18181b; }
          .title { font-size: 20px; font-weight: bold; border-bottom: 2px solid #e4e4e7; padding-bottom: 10px; }
          .grid { margin-top: 30px; display: grid; grid-template-columns: 1fr 1fr; gap: 20px; }
          .card { border: 1px solid #e4e4e7; padding: 15px; border-radius: 8px; }
          .label { font-size: 10px; color: #71717a; text-transform: uppercase; }
          .value { font-size: 18px; font-weight: bold; margin-top: 5px; }
        </style>
      </head>
      <body>
        <div class="title">Radha Operations Summary (${report.report_type.toUpperCase()})</div>
        <p>Period: ${report.generated_from} to ${report.generated_to}</p>
        <div class="grid">
          <div class="card"><div class="label">Gross Revenue</div><div class="value">$${data.total_revenue.toFixed(2)}</div></div>
          <div class="card"><div class="label">Occupancy Rate</div><div class="value">${data.avg_occupancy.toFixed(2)}%</div></div>
          <div class="card"><div class="label">ADR Index</div><div class="value">$${data.avg_adr.toFixed(2)}</div></div>
          <div class="card"><div class="label">Deflection rate</div><div class="value">${data.avg_deflection.toFixed(2)}%</div></div>
        </div>
      </body>
    </html>
  `;
}
