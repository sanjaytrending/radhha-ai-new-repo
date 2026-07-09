'use client';

import React, { useState, useEffect } from 'react';
import { useSession } from 'next-auth/react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Building,
  Download,
  RefreshCw,
  X,
  Target,
  Award,
  Sparkles,
  Loader2
} from 'lucide-react';

interface KPITargets {
  target_occupancy: number;
  target_adr: number;
  target_revpar: number;
  target_revenue: number;
  target_deflection_rate: number;
  target_satisfaction: number;
}

interface AnalyticsRow {
  date: string;
  adr: number;
  revpar: number;
  occupancy_rate: number;
  total_bookings_count: number;
  deflection_rate: number;
  avg_staff_response_seconds: number;
  daily_revenue: number;
  monthly_revenue: number;
  outstanding_payments: number;
  refunds: number;
  conversations_handled: number;
  escalation_rate: number;
  token_usage: number;
  ai_cost: number;
  whatsapp_cost: number;
  guest_stats: {
    new_guests: number;
    returning_guests: number;
    repeat_booking_rate: number;
    avg_stay_length: number;
  };
  guest_satisfaction: number;
  forecast_occupancy: number;
  forecast_revenue: number;
  booking_sources?: Record<string, number>;
}




export default function AnalyticsDashboard() {
  const { data: session } = useSession();
  const hotelId = (session?.user as any)?.hotel_id;
  const [range, setRange] = useState<'7d' | '30d' | '90d'>('30d');
  const [kpi, setKpi] = useState<KPITargets>({
    target_occupancy: 75.00,
    target_adr: 150.00,
    target_revpar: 112.50,
    target_revenue: 50000.00,
    target_deflection_rate: 60.00,
    target_satisfaction: 4.50
  });

  const [dataRows, setDataRows] = useState<AnalyticsRow[]>([]);
  const [staffRows, setStaffRows] = useState<{ name: string; role: string; handled: number; takeovers: number; speed: number }[]>([]);
  const [loading, setLoading] = useState(true);

  // Edit KPI modal state
  const [showKpiModal, setShowKpiModal] = useState(false);
  const [targetOccupancy, setTargetOccupancy] = useState('75.00');
  const [targetADR, setTargetADR] = useState('150.00');
  const [targetRevenue, setTargetRevenue] = useState('50000.00');
  const [targetDeflection, setTargetDeflection] = useState('60.00');
  const [targetSatisfaction, setTargetSatisfaction] = useState('4.50');

  const [isCompiling, setIsCompiling] = useState(false);

  async function loadAnalyticsData() {
    try {
      setLoading(true);
      const [kpiRes, summaryRes] = await Promise.all([
        fetch(`/api/analytics/kpi?hotel_id=${hotelId}`),
        fetch(`/api/analytics/summary?hotel_id=${hotelId}&range=${range}`)
      ]);

      const [kpiData, summaryData] = await Promise.all([
        kpiRes.json(),
        summaryRes.json()
      ]);

      if (kpiData.success) {
        setKpi(kpiData.kpi);
        // Pre-populate editing states
        setTargetOccupancy(kpiData.kpi.target_occupancy.toString());
        setTargetADR(kpiData.kpi.target_adr.toString());
        setTargetRevenue(kpiData.kpi.target_revenue.toString());
        setTargetDeflection(kpiData.kpi.target_deflection_rate.toString());
        setTargetSatisfaction(kpiData.kpi.target_satisfaction.toString());
      }

      if (summaryData.success && summaryData.data.length > 0) {
        setDataRows(summaryData.data);
      } else {
        setDataRows([]);
      }
      if (summaryData.success && summaryData.staff) {
        setStaffRows(summaryData.staff);
      } else {
        setStaffRows([]);
      }
    } catch (err) {
      console.error('[Load Analytics Failed]:', err);
      setDataRows([]);
      setStaffRows([]);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (hotelId) loadAnalyticsData();
  }, [range, hotelId]);

  const handleUpdateKPIs = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await fetch('/api/analytics/kpi', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          hotel_id: hotelId,
          target_occupancy: targetOccupancy,
          target_adr: targetADR,
          target_revpar: (parseFloat(targetOccupancy) / 100 * parseFloat(targetADR)).toFixed(2),
          target_revenue: targetRevenue,
          target_deflection_rate: targetDeflection,
          target_satisfaction: targetSatisfaction
        })
      });

      const data = await res.json();
      if (data.success) {
        setKpi(data.kpi);
        setShowKpiModal(false);
      }
    } catch {
      alert('Failed to update KPIs.');
    }
  };

  const handleCompileReport = async () => {
    try {
      setIsCompiling(true);
      const today = new Date();
      const todayStr = today.toISOString().slice(0, 10);

      const res = await fetch('/api/analytics/reports', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          hotel_id: hotelId,
          report_type: 'daily',
          date: todayStr
        })
      });

      if (res.ok) {
        alert('Daily report aggregated and compiled successfully!');
        await loadAnalyticsData();
      } else {
        throw new Error('Report compilation returned error status.');
      }
    } catch (err: any) {
      alert(`Aggregation trigger failed: ${err.message || 'Error occurred'}`);
    } finally {
      setIsCompiling(false);
    }
  };

  const handleExport = (format: 'csv' | 'excel' | 'pdf') => {
    const today = new Date();
    const todayStr = today.toISOString().slice(0, 10);
    const url = `/api/analytics/reports?hotel_id=${hotelId}&report_type=daily&date=${todayStr}&export=${format}`;
    window.open(url, '_blank');
  };

  // Compute averages of current visible dataRows
  const current = dataRows.length > 0 ? dataRows[dataRows.length - 1] : {
    adr: 0,
    revpar: 0,
    occupancy_rate: 0,
    total_bookings_count: 0,
    deflection_rate: 0,
    avg_staff_response_seconds: 0,
    daily_revenue: 0,
    monthly_revenue: 0,
    outstanding_payments: 0,
    refunds: 0,
    conversations_handled: 0,
    escalation_rate: 0,
    token_usage: 0,
    ai_cost: 0,
    whatsapp_cost: 0,
    guest_satisfaction: 0,
    forecast_occupancy: 0,
    forecast_revenue: 0,
    booking_sources: {},
    guest_stats: { new_guests: 0, returning_guests: 0, repeat_booking_rate: 0, avg_stay_length: 0 }
  };
  const rowCount = dataRows.length || 1;
  const avgOccupancy = dataRows.reduce((sum, r) => sum + r.occupancy_rate, 0) / rowCount;
  const avgADR = dataRows.reduce((sum, r) => sum + r.adr, 0) / rowCount;
  const totalRevenue = dataRows.reduce((sum, r) => sum + r.daily_revenue, 0);
  
  const satisfactionRows = dataRows.filter(r => r.guest_satisfaction !== null && r.guest_satisfaction !== undefined);
  const avgSatisfaction = satisfactionRows.length > 0
    ? satisfactionRows.reduce((sum, r) => sum + r.guest_satisfaction, 0) / satisfactionRows.length
    : null;
    
  const avgDeflection = dataRows.reduce((sum, r) => sum + r.deflection_rate, 0) / rowCount;

  // Booking channels totals
  const aggregatedSources: Record<string, number> = {
    website: 0,
    whatsapp: 0,
    walk_in: 0,
    phone: 0,
    staff: 0,
    ota: 0
  };
  dataRows.forEach((row) => {
    if (row.booking_sources) {
      Object.entries(row.booking_sources).forEach(([src, count]) => {
        if (src in aggregatedSources) aggregatedSources[src] += count;
      });
    }
  });

  if (loading) {
    return (
      <div className="flex h-96 items-center justify-center gap-2">
        <Loader2 className="h-5 w-5 animate-spin text-neutral-400" />
        <span className="text-xs text-neutral-500 font-medium">Loading property metrics...</span>
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Header Controls */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between border-b border-neutral-200 dark:border-neutral-800 pb-5">
        <div>
          <h1 className="text-xl font-bold tracking-tight">PMS Operations Analytics</h1>
          <p className="text-xs text-neutral-500 mt-0.5">Historical property aggregates, guest satisfaction ratings, and automated reports export.</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Range Selection */}
          <select
            value={range}
            onChange={(e: any) => setRange(e.target.value)}
            className="bg-transparent border border-neutral-200 dark:border-neutral-800 rounded-lg text-xs px-3 py-2 focus:outline-none"
          >
            <option value="7d">Last 7 Days</option>
            <option value="30d">Last 30 Days</option>
            <option value="90d">Last 90 Days</option>
          </select>

          {/* Aggregator Trigger */}
          <button
            onClick={handleCompileReport}
            disabled={isCompiling}
            className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 hover:bg-neutral-50 px-3.5 py-2 text-xs font-semibold disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isCompiling ? 'animate-spin' : ''}`} />
            Compile Daily
          </button>

          {/* Export Dropdown */}
          <div className="relative group">
            <button className="inline-flex items-center gap-1.5 rounded-lg bg-neutral-900 text-white dark:bg-white dark:text-neutral-950 px-3.5 py-2 text-xs font-bold transition-colors">
              <Download className="h-3.5 w-3.5" />
              Export Report
            </button>
            <div className="absolute right-0 top-full mt-1 hidden group-hover:block w-32 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 shadow-lg py-1 z-30">
              <button onClick={() => handleExport('csv')} className="w-full text-left px-4 py-2 text-xs hover:bg-neutral-50 dark:hover:bg-neutral-900 font-medium">CSV Spreadsheet</button>
              <button onClick={() => handleExport('excel')} className="w-full text-left px-4 py-2 text-xs hover:bg-neutral-50 dark:hover:bg-neutral-900 font-medium">Excel Format</button>
              <button onClick={() => window.print()} className="w-full text-left px-4 py-2 text-xs hover:bg-neutral-50 dark:hover:bg-neutral-900 font-medium">Print Report</button>
            </div>
          </div>
        </div>
      </div>

        <>
          {/* KPI Benchmark Comparisons Grid */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {/* Occupancy Target */}
        <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-4 shadow-xs">
          <div className="flex items-center justify-between text-neutral-400">
            <span className="text-[10px] font-semibold uppercase tracking-wider">Occupancy vs Target</span>
            <Target className="h-4 w-4" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-xl font-bold">{avgOccupancy.toFixed(1)}%</span>
            <span className="text-xs text-neutral-400 font-mono">Target: {kpi.target_occupancy}%</span>
          </div>
          <p className={`text-[10px] font-mono mt-2 ${avgOccupancy >= kpi.target_occupancy ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-500'}`}>
            {avgOccupancy >= kpi.target_occupancy ? `+${(avgOccupancy - kpi.target_occupancy).toFixed(1)}% above benchmark` : `-${(kpi.target_occupancy - avgOccupancy).toFixed(1)}% below benchmark`}
          </p>
        </div>

        {/* ADR Target */}
        <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-4 shadow-xs">
          <div className="flex items-center justify-between text-neutral-400">
            <span className="text-[10px] font-semibold uppercase tracking-wider">ADR Index vs Target</span>
            <Building className="h-4 w-4" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-xl font-bold">${avgADR.toFixed(2)}</span>
            <span className="text-xs text-neutral-400 font-mono">Target: ${kpi.target_adr}</span>
          </div>
          <p className={`text-[10px] font-mono mt-2 ${avgADR >= kpi.target_adr ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-500'}`}>
            {avgADR >= kpi.target_adr ? `+$${(avgADR - kpi.target_adr).toFixed(2)} above benchmark` : `-$${(kpi.target_adr - avgADR).toFixed(2)} below benchmark`}
          </p>
        </div>

        {/* Deflection Target */}
        <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-4 shadow-xs">
          <div className="flex items-center justify-between text-neutral-400">
            <span className="text-[10px] font-semibold uppercase tracking-wider">AI Deflection Target</span>
            <RefreshCw className="h-4 w-4" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-xl font-bold">{avgDeflection.toFixed(1)}%</span>
            <span className="text-xs text-neutral-400 font-mono">Target: {kpi.target_deflection_rate}%</span>
          </div>
          <p className={`text-[10px] font-mono mt-2 ${avgDeflection >= kpi.target_deflection_rate ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-500'}`}>
            {avgDeflection >= kpi.target_deflection_rate ? `+${(avgDeflection - kpi.target_deflection_rate).toFixed(1)}% above deflection target` : `-${(kpi.target_deflection_rate - avgDeflection).toFixed(1)}% below target`}
          </p>
        </div>

        {/* Satisfaction Target */}
        <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-4 shadow-xs relative">
          <button
            onClick={() => setShowKpiModal(true)}
            className="absolute right-3 bottom-3 text-[9px] font-bold text-neutral-400 hover:text-neutral-950 dark:hover:text-white border border-neutral-200 dark:border-neutral-800 rounded px-1.5 py-0.5"
          >
            Adjust Target
          </button>
          <div className="flex items-center justify-between text-neutral-400">
            <span className="text-[10px] font-semibold uppercase tracking-wider">Guest Satisfaction</span>
            <Award className="h-4 w-4" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-xl font-bold">
              {avgSatisfaction !== null ? `${avgSatisfaction.toFixed(2)}/5.00` : 'No Data'}
            </span>
            <span className="text-xs text-neutral-400 font-mono">Target: {kpi.target_satisfaction}</span>
          </div>
          <p className={`text-[10px] font-mono mt-2 ${avgSatisfaction !== null && avgSatisfaction >= kpi.target_satisfaction ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-500'}`}>
            {avgSatisfaction !== null
              ? (avgSatisfaction >= kpi.target_satisfaction ? `Rating matches expectation` : `Needs review`)
              : `No satisfaction reviews recorded`
            }
          </p>
        </div>
      </div>

      {/* Revenue & Growth Comparison block */}
      <div className="grid gap-6 md:grid-cols-3">
        {/* Revenue totals card */}
        <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-5 shadow-xs space-y-4">
          <h2 className="text-xs font-bold uppercase tracking-wider text-neutral-400">Gross Property Revenues</h2>

          <div className="space-y-3">
            <div className="flex justify-between border-b border-neutral-100 dark:border-neutral-900 pb-2">
              <span className="text-xs text-neutral-500">Period Room Revenues</span>
              <span className="text-sm font-bold text-neutral-800 dark:text-neutral-200">${totalRevenue.toFixed(2)}</span>
            </div>
            <div className="flex justify-between border-b border-neutral-100 dark:border-neutral-900 pb-2">
              <span className="text-xs text-neutral-500">Outstanding Balances</span>
              <span className="text-sm font-bold text-neutral-800 dark:text-neutral-200">${current.outstanding_payments.toFixed(2)}</span>
            </div>
            <div className="flex justify-between border-b border-neutral-100 dark:border-neutral-900 pb-2">
              <span className="text-xs text-neutral-500">Refunds Logged</span>
              <span className="text-sm font-bold text-rose-600">${current.refunds.toFixed(2)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-xs text-neutral-500">Expected Month-to-Date</span>
              <span className="text-sm font-bold text-emerald-600">${current.monthly_revenue.toFixed(2)}</span>
            </div>
          </div>
        </div>

        {/* Guest CRM stats card */}
        <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-5 shadow-xs space-y-4">
          <h2 className="text-xs font-bold uppercase tracking-wider text-neutral-400">Guest CRM Analytics</h2>

          <div className="space-y-3">
            <div className="flex justify-between border-b border-neutral-100 dark:border-neutral-900 pb-2">
              <span className="text-xs text-neutral-500">New Guest Registrations</span>
              <span className="text-sm font-bold text-neutral-800 dark:text-neutral-200">{current.guest_stats.new_guests} guest profiles</span>
            </div>
            <div className="flex justify-between border-b border-neutral-100 dark:border-neutral-900 pb-2">
              <span className="text-xs text-neutral-500">Returning Stay Count</span>
              <span className="text-sm font-bold text-neutral-800 dark:text-neutral-200">{current.guest_stats.returning_guests} active stays</span>
            </div>
            <div className="flex justify-between border-b border-neutral-100 dark:border-neutral-900 pb-2">
              <span className="text-xs text-neutral-500">Repeat Reservation Rate</span>
              <span className="text-sm font-bold text-neutral-800 dark:text-neutral-200">{current.guest_stats.repeat_booking_rate}%</span>
            </div>
            <div className="flex justify-between">
              <span className="text-xs text-neutral-500">Average Stay Duration</span>
              <span className="text-sm font-bold text-neutral-800 dark:text-neutral-200">{current.guest_stats.avg_stay_length} night stays</span>
            </div>
          </div>
        </div>

        {/* Forecast predictions lookahead */}
        <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-5 shadow-xs space-y-4">
          <h2 className="text-xs font-bold uppercase tracking-wider text-neutral-400">7-Day Lookahead Forecast</h2>

          <div className="space-y-3">
            <div className="flex justify-between border-b border-neutral-100 dark:border-neutral-900 pb-2">
              <span className="text-xs text-neutral-500">Expected Occupancy Avg</span>
              <span className="text-sm font-bold text-neutral-800 dark:text-neutral-200">{current.forecast_occupancy.toFixed(1)}%</span>
            </div>
            <div className="flex justify-between border-b border-neutral-100 dark:border-neutral-900 pb-2">
              <span className="text-xs text-neutral-500">Forecasted Daily Revenues</span>
              <span className="text-sm font-bold text-neutral-800 dark:text-neutral-200">${current.forecast_revenue.toFixed(2)}/day</span>
            </div>
            <p className="text-[10px] text-neutral-400 leading-normal font-mono pt-1">
              Calculations derived from upcoming checked-in bookings status blocks scheduled for check-in over the next 7 days.
            </p>
          </div>
        </div>
      </div>

      {/* Heatmap & Booking Channels Distribution */}
      <div className="grid gap-6 md:grid-cols-3">
        {/* Booking channels breakdown table */}
        <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-5 shadow-xs md:col-span-1 space-y-4">
          <h2 className="text-xs font-bold uppercase tracking-wider text-neutral-400">Booking Source Channels</h2>

          <div className="space-y-2.5">
            {Object.entries(aggregatedSources).map(([src, count]) => {
              const total = Object.values(aggregatedSources).reduce((a, b) => a + b, 0) || 1;
              const percent = (count / total) * 100;
              return (
                <div key={src} className="text-xs">
                  <div className="flex justify-between font-mono text-[11px] text-neutral-600 dark:text-neutral-300">
                    <span className="capitalize">{src.replace('_', ' ')}</span>
                    <span>{count} bookings ({percent.toFixed(1)}%)</span>
                  </div>
                  <div className="mt-1 h-1 w-full bg-neutral-100 dark:bg-neutral-900 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-neutral-900 dark:bg-white transition-all"
                      style={{ width: `${percent}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Occupancy Heatmap Scheduler */}
        <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-5 shadow-xs md:col-span-2 space-y-4">
          <h2 className="text-xs font-bold uppercase tracking-wider text-neutral-400">Daily Occupancy History Heatmap</h2>

          <div className="flex flex-col gap-2 font-mono">
            {/* Grid rows */}
            <div className="grid grid-cols-5 gap-2 text-center text-[10px] text-neutral-400">
              {dataRows.map((r) => (
                <div key={r.date} className="rounded-lg border border-neutral-100 dark:border-neutral-900 bg-neutral-50/50 dark:bg-neutral-900/10 p-3 space-y-1">
                  <div className="text-[9px] font-semibold">{r.date.slice(5)}</div>
                  <div className={`text-xs font-bold ${r.occupancy_rate >= 80 ? 'text-emerald-600' : 'text-neutral-800 dark:text-neutral-200'}`}>
                    {r.occupancy_rate.toFixed(0)}%
                  </div>
                  <div className="text-[8px] text-neutral-400">
                    {r.total_bookings_count} res
                  </div>
                </div>
              ))}
            </div>
            <p className="text-[9px] text-neutral-400 font-normal leading-normal mt-2">
              Heatmap lists property room utilization rates for the selected timeframe. High occupancy slots resolve in green color accents.
            </p>
          </div>
        </div>
      </div>

      {/* Staff Leaderboard and AI Deflections logs */}
      <div className="grid gap-6 md:grid-cols-2">
        {/* Staff leaderboard */}
        <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-5 shadow-xs">
          <div className="flex items-center gap-1.5 border-b border-neutral-100 dark:border-neutral-900 pb-3 mb-3">
            <Award className="h-4 w-4 text-neutral-400" />
            <h2 className="text-xs font-bold uppercase tracking-wider text-neutral-400">Staff Response & Takeover leaderboard</h2>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse font-mono">
              <thead>
                <tr className="border-b border-neutral-200 dark:border-neutral-800 text-neutral-400">
                  <th className="py-2 font-medium">Name</th>
                  <th className="py-2 font-medium">Role</th>
                  <th className="py-2 font-medium text-right">Handled</th>
                  <th className="py-2 font-medium text-right">Takeovers</th>
                  <th className="py-2 font-medium text-right">Response Speed</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 dark:divide-neutral-900 text-neutral-800 dark:text-neutral-200">
                {staffRows.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-4 text-center text-neutral-500 font-mono">No staff activity logged for this period.</td>
                  </tr>
                ) : (
                  staffRows.map((staff, idx) => (
                    <tr key={idx} className="hover:bg-neutral-50/50 dark:hover:bg-neutral-900/10">
                      <td className="py-2.5 font-semibold text-neutral-900 dark:text-white">{staff.name}</td>
                      <td className="py-2.5 text-neutral-500">{staff.role}</td>
                      <td className="py-2.5 text-right">{staff.handled} chats</td>
                      <td className="py-2.5 text-right">{staff.takeovers} escalations</td>
                      <td className="py-2.5 text-right text-emerald-600">{staff.speed}s avg</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* AI Metrics Details */}
        <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-5 shadow-xs space-y-4">
          <div className="flex items-center justify-between border-b border-neutral-100 dark:border-neutral-900 pb-3">
            <h2 className="text-xs font-bold uppercase tracking-wider text-neutral-400">Automated Concierge Performance Logs</h2>
            <Sparkles className="h-4 w-4 text-neutral-400" />
          </div>

          <div className="space-y-3 text-xs">
            <div className="flex justify-between border-b border-neutral-100 dark:border-neutral-900 pb-2">
              <span className="text-neutral-500">Conversations Handled</span>
              <span className="font-bold text-neutral-800 dark:text-neutral-200">{current.conversations_handled} threads</span>
            </div>
            <div className="flex justify-between border-b border-neutral-100 dark:border-neutral-900 pb-2">
              <span className="text-neutral-500">AI Resolution Deflection Rate</span>
              <span className="font-bold text-neutral-800 dark:text-neutral-200">{current.deflection_rate.toFixed(1)}% resolved by AI</span>
            </div>
            <div className="flex justify-between border-b border-neutral-100 dark:border-neutral-900 pb-2">
              <span className="text-neutral-500">Staff Escalation Rate</span>
              <span className="font-bold text-amber-500">{current.escalation_rate.toFixed(1)}% takeover logs</span>
            </div>
            <div className="flex justify-between border-b border-neutral-100 dark:border-neutral-900 pb-2">
              <span className="text-neutral-500">Gemini/OpenAI Token Cost</span>
              <span className="font-bold text-neutral-800 dark:text-neutral-200">${current.ai_cost.toFixed(4)} ({current.token_usage} tokens)</span>
            </div>
            <div className="flex justify-between">
              <span className="text-neutral-500">WhatsApp Meta Cloud Charges</span>
              <span className="font-bold text-neutral-800 dark:text-neutral-200">${current.whatsapp_cost.toFixed(2)}</span>
            </div>
          </div>
        </div>
      </div>
      </>

      {/* Adjust Benchmark KPIs Dialog Drawer */}
      <AnimatePresence>
        {showKpiModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            {/* Backdrop */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setShowKpiModal(false)}
              className="absolute inset-0 bg-black/40 backdrop-blur-xs"
            />
            {/* Box */}
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="relative w-full max-w-md bg-white dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl p-6 shadow-xl space-y-6"
            >
              <div className="flex items-start justify-between border-b border-neutral-100 dark:border-neutral-900 pb-3">
                <div>
                  <h2 className="text-base font-bold">Adjust Performance benchmarks</h2>
                  <p className="text-xs text-neutral-400 mt-0.5">Define property operational KPI targets.</p>
                </div>
                <button
                  onClick={() => setShowKpiModal(false)}
                  className="rounded-lg p-1 text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-900"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <form onSubmit={handleUpdateKPIs} className="space-y-4">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-[10px] font-semibold uppercase text-neutral-400 block mb-1">Target Occupancy (%)</label>
                    <input
                      type="number"
                      step="0.1"
                      required
                      value={targetOccupancy}
                      onChange={(e) => setTargetOccupancy(e.target.value)}
                      className="w-full bg-transparent text-sm border border-neutral-200 dark:border-neutral-800 rounded-lg px-3 py-2 focus:outline-none focus:ring-1 focus:ring-neutral-400"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-semibold uppercase text-neutral-400 block mb-1">Target ADR ($)</label>
                    <input
                      type="number"
                      step="0.1"
                      required
                      value={targetADR}
                      onChange={(e) => setTargetADR(e.target.value)}
                      className="w-full bg-transparent text-sm border border-neutral-200 dark:border-neutral-800 rounded-lg px-3 py-2 focus:outline-none focus:ring-1 focus:ring-neutral-400"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-[10px] font-semibold uppercase text-neutral-400 block mb-1">Target Monthly Revenue ($)</label>
                    <input
                      type="number"
                      required
                      value={targetRevenue}
                      onChange={(e) => setTargetRevenue(e.target.value)}
                      className="w-full bg-transparent text-sm border border-neutral-200 dark:border-neutral-800 rounded-lg px-3 py-2 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-semibold uppercase text-neutral-400 block mb-1">Target AI Deflection (%)</label>
                    <input
                      type="number"
                      step="0.1"
                      required
                      value={targetDeflection}
                      onChange={(e) => setTargetDeflection(e.target.value)}
                      className="w-full bg-transparent text-sm border border-neutral-200 dark:border-neutral-800 rounded-lg px-3 py-2 focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-[10px] font-semibold uppercase text-neutral-400 block mb-1">Target Satisfaction (0.00 to 5.00)</label>
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    max="5"
                    required
                    value={targetSatisfaction}
                    onChange={(e) => setTargetSatisfaction(e.target.value)}
                    className="w-full bg-transparent text-sm border border-neutral-200 dark:border-neutral-800 rounded-lg px-3 py-2 focus:outline-none"
                  />
                </div>

                <div className="flex justify-end gap-2 border-t border-neutral-100 dark:border-neutral-900 pt-4">
                  <button
                    type="button"
                    onClick={() => setShowKpiModal(false)}
                    className="rounded-lg border border-neutral-200 hover:bg-neutral-50 dark:border-neutral-800 dark:hover:bg-neutral-900 px-4 py-2 text-xs font-semibold"
                  >
                    Close
                  </button>
                  <button
                    type="submit"
                    className="rounded-lg bg-neutral-900 hover:bg-neutral-800 text-white dark:bg-white dark:hover:bg-neutral-100 dark:text-neutral-950 px-4 py-2 text-xs font-bold transition-colors"
                  >
                    Save Target Benchmarks
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
