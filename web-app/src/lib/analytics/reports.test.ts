import { describe, it, expect } from 'vitest';
import { exportReportToCSV, exportReportToExcel, exportReportToPrintable } from './reports';

describe('Analytics Reports', () => {
  const mockReport = {
    id: 'report-123',
    report_type: 'daily',
    date: '2026-06-01',
    generated_from: '2026-06-01',
    generated_to: '2026-06-01',
    data: {
      total_revenue: 15000.50,
      bookings_count: 12,
      conversations_handled: 45,
      outstanding_payments: 3200.00,
      refunds: 150.00,
      avg_occupancy: 78.5,
      avg_adr: 250.00,
      avg_revpar: 196.25,
      avg_deflection: 85.3,
      avg_staff_response_seconds: 45,
      avg_guest_satisfaction: 4.7,
      total_ai_cost: 12.50,
      total_token_usage: 150000,
      total_whatsapp_cost: 5.75,
      booking_sources: { website: 8, whatsapp: 2, walk_in: 1, phone: 1, staff: 0, ota: 0 },
      growth: { revenue_growth: 12.5, occupancy_growth: 5.2 },
    },
  };

  const mockReportNoSatisfaction = {
    ...mockReport,
    data: {
      ...mockReport.data,
      avg_guest_satisfaction: null,
    },
  };

  it('exportReportToCSV should include header and values', () => {
    const csv = exportReportToCSV(mockReport);
    expect(csv).toContain('Metric,Value');
    expect(csv).toContain('15000.5');
    expect(csv).toContain('daily');
    expect(csv).toContain('Booking Source: website');
    expect(csv.split('\n').length).toBeGreaterThan(18);
  });

  it('exportReportToExcel should contain HTML table with metrics', () => {
    const html = exportReportToExcel(mockReport);
    expect(html).toContain('<table');
    expect(html).toContain('Radha PMS Summary Report');
    expect(html).toContain('DAILY');
    expect(html).toContain('Total Revenue');
    expect(html).toContain('Occupancy Rate');
    expect(html).toContain('Average Daily Rate');
    expect(html).toContain('Guest Satisfaction');
    expect(html).toContain('4.70/5.00');
  });

  it('exportReportToExcel should handle null guest satisfaction gracefully', () => {
    const html = exportReportToExcel(mockReportNoSatisfaction);
    expect(html).toContain('Guest Satisfaction');
    expect(html).toContain('No Data');
  });

  it('exportReportToPrintable should contain formatted cards', () => {
    const html = exportReportToPrintable(mockReport);
    expect(html).toContain('Gross Revenue');
    expect(html).toContain('15000.50');
    expect(html).toContain('78.50');
    expect(html).toContain('ADR Index');
    expect(html).toContain('Deflection rate');
  });
});

