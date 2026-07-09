'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { useSession } from 'next-auth/react';
import { motion } from 'framer-motion';
import {
  DollarSign, TrendingUp, TrendingDown, Calendar,
  Bed, BarChart3, Clock, Sparkles, Settings,
  Check, X, Loader2, RefreshCw, AlertTriangle
} from 'lucide-react';
import MetricCard from '@/components/ui/MetricCard';
import StatusBadge from '@/components/ui/StatusBadge';

interface RevenueDashboardData {
  summary: {
    adr: number; revpar: number; occupancy: number; totalRevenue: number;
    pickup: number; forecastOccupancy: number; forecastRevenue: number; avgLos: number;
  };
  trends: Array<{ date: string; adr: number; revpar: number; occupancy: number; revenue: number }>;
  heatmap: Array<{ date: string; occupancy: number; adr: number; available: number; booked: number }>;
  forecasts: Array<{ date: string; predictedOccupancy: number; predictedAdr: number; demandLevel: string; confidenceLow: number; confidenceHigh: number }>;
  recommendations: Array<{
    id: string; roomTypeId: string; roomTypeName: string; currentRate: number;
    recommendedRate: number; confidence: number; reasoning: string; factors: string[]; date: string;
  }>;
  dynamicPricing: Array<{
    id: string; name: string; ruleType: string; adjustmentType: string;
    adjustmentValue: number; isActive: boolean; priority: number;
  }>;
}

const demandLevelVariant = (level: string) => {
  switch (level.toLowerCase()) {
    case 'high': return 'success' as const;
    case 'medium': return 'warning' as const;
    case 'low': return 'neutral' as const;
    default: return 'info' as const;
  }
};

const formatCurrency = (n: number) =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(n);

const formatPercent = (n: number) => `${n.toFixed(1)}%`;

const formatDay = (dateStr: string) => {
  const d = new Date(dateStr);
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
};

const occupancyColor = (pct: number) => {
  if (pct >= 85) return 'bg-emerald-500';
  if (pct >= 70) return 'bg-emerald-400';
  if (pct >= 50) return 'bg-amber-400';
  if (pct >= 30) return 'bg-orange-400';
  return 'bg-rose-400';
};

const occupancyLabel = (pct: number) => {
  if (pct >= 85) return 'High';
  if (pct >= 70) return 'Good';
  if (pct >= 50) return 'Moderate';
  if (pct >= 30) return 'Low';
  return 'Critical';
};

export default function RevenuePage() {
  const { data: session } = useSession();
  const hotelId = (session?.user as any)?.hotel_id;

  const [data, setData] = useState<RevenueDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [applyingId, setApplyingId] = useState<string | null>(null);

  const fetchRevenue = useCallback(async () => {
    if (!hotelId) return;
    try {
      setLoading(true);
      setError(null);
      const res = await fetch(`/api/revenue?hotel_id=${hotelId}`);
      const json = await res.json();
      if (json.success) {
        setData(json.data);
      } else {
        setError(json.error || 'Failed to load revenue data');
      }
    } catch (err: any) {
      setError(err.message || 'Network error');
    } finally {
      setLoading(false);
    }
  }, [hotelId]);

  useEffect(() => {
    if (hotelId) fetchRevenue();
  }, [fetchRevenue]);

  const handleApplyRecommendation = async (recId: string) => {
    try {
      setApplyingId(recId);
      const res = await fetch('/api/revenue/apply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ hotel_id: hotelId, recommendation_id: recId })
      });
      const json = await res.json();
      if (json.success) {
        await fetchRevenue();
      } else {
        alert(json.error || 'Failed to apply recommendation');
      }
    } catch (err: any) {
      alert(err.message || 'Error applying recommendation');
    } finally {
      setApplyingId(null);
    }
  };

  const handleToggleRule = async (ruleId: string, currentActive: boolean) => {
    try {
      const res = await fetch('/api/revenue/rules', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ hotel_id: hotelId, rule_id: ruleId, is_active: !currentActive })
      });
      const json = await res.json();
      if (json.success) {
        await fetchRevenue();
      }
    } catch (err: any) {
      console.error('[Revenue] Toggle rule failed:', err);
    }
  };

  const s = data?.summary;
  const maxTrendAdr = data?.trends ? Math.max(...data.trends.map(t => t.adr), 1) : 1;
  const maxForecastOcc = data?.forecasts ? Math.max(...data.forecasts.map(f => f.predictedOccupancy), 100) : 100;

  if (loading) {
    return (
      <div className="flex h-96 items-center justify-center gap-2">
        <Loader2 className="h-5 w-5 animate-spin text-neutral-400" />
        <span className="text-xs text-neutral-500 font-medium">Loading revenue data...</span>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex flex-col items-center justify-center h-96 gap-4 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-8 max-w-7xl mx-auto">
        <AlertTriangle className="h-10 w-10 text-rose-400" />
        <p className="text-sm text-neutral-500 text-center">{error}</p>
        <button onClick={fetchRevenue} className="inline-flex items-center gap-1.5 rounded-lg bg-neutral-900 text-white dark:bg-white dark:text-neutral-950 px-4 py-2 text-xs font-bold transition-colors">
          <RefreshCw className="h-3.5 w-3.5" /> Retry
        </button>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="flex flex-col items-center justify-center h-96 gap-4 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-8 max-w-7xl mx-auto">
        <BarChart3 className="h-10 w-10 text-neutral-300" />
        <p className="text-sm text-neutral-500">No revenue data available yet. Data will appear once bookings start coming in.</p>
        <button onClick={fetchRevenue} className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 dark:border-neutral-800 px-4 py-2 text-xs font-semibold">
          <RefreshCw className="h-3.5 w-3.5" /> Refresh
        </button>
      </div>
    );
  }

  const todayEntry = data.heatmap.length > 0 ? data.heatmap[data.heatmap.length - 1] : null;
  const todayAvailable = todayEntry ? todayEntry.available - todayEntry.booked : 0;

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between border-b border-neutral-200 dark:border-neutral-800 pb-5">
        <div>
          <h1 className="text-xl font-bold tracking-tight">Revenue Management</h1>
          <p className="text-xs text-neutral-500 mt-0.5">AI-powered RMS dashboard — ADR, occupancy, forecasts, and dynamic pricing.</p>
        </div>
        <button onClick={fetchRevenue} className="rounded-lg border border-neutral-200 dark:border-neutral-800 p-2 hover:bg-neutral-50 dark:hover:bg-neutral-900 transition-colors">
          <RefreshCw className="h-4 w-4" />
        </button>
      </div>

      {/* KPI Cards */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-6">
        <MetricCard title="ADR" value={formatCurrency(s?.adr ?? 0)} icon={TrendingUp} />
        <MetricCard title="RevPAR" value={formatCurrency(s?.revpar ?? 0)} icon={BarChart3} />
        <MetricCard title="Occupancy" value={formatPercent(s?.occupancy ?? 0)} icon={Bed} progressBar={{ percentage: s?.occupancy ?? 0, colorClass: 'bg-indigo-500' }} />
        <MetricCard title="Total Revenue" value={formatCurrency(s?.totalRevenue ?? 0)} icon={DollarSign} />
        <MetricCard title="Pickup" value={formatCurrency(s?.pickup ?? 0)} icon={TrendingDown} />
        <MetricCard title="Avg LOS" value={`${(s?.avgLos ?? 0).toFixed(1)} nights`} icon={Clock} />
      </div>

      {/* Trend Chart & Heatmap */}
      <div className="grid gap-6 md:grid-cols-2">
        <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-5 shadow-xs space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-bold uppercase tracking-wider text-neutral-400">7-Day ADR & RevPAR Trend</h2>
            <BarChart3 className="h-4 w-4 text-neutral-400" />
          </div>
          {data.trends.length === 0 ? (
            <p className="text-xs text-neutral-500 font-mono text-center py-8">No trend data available</p>
          ) : (
            <div className="space-y-4">
              <div>
                <span className="text-[10px] font-semibold text-neutral-500 mb-1.5 block">ADR</span>
                <div className="flex items-end gap-1.5 h-24">
                  {data.trends.map((t, i) => (
                    <div key={t.date} className="flex-1 flex flex-col items-center gap-1 group relative">
                      <motion.div
                        initial={{ height: 0 }}
                        animate={{ height: `${(t.adr / maxTrendAdr) * 100}%` }}
                        transition={{ delay: i * 0.03, duration: 0.4 }}
                        className="w-full rounded-t bg-indigo-500/80 dark:bg-indigo-400/80 min-h-[4px]"
                      />
                      <span className="text-[8px] text-neutral-400 font-mono">{new Date(t.date).getDate()}</span>
                      <div className="absolute -top-6 left-1/2 -translate-x-1/2 opacity-0 group-hover:opacity-100 transition-opacity bg-neutral-900 text-white dark:bg-white dark:text-neutral-950 text-[9px] rounded px-1.5 py-0.5 whitespace-nowrap z-10">
                        {formatCurrency(t.adr)}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
              <div>
                <span className="text-[10px] font-semibold text-neutral-500 mb-1.5 block">RevPAR</span>
                <div className="flex items-end gap-1.5 h-20">
                  {data.trends.map((t, i) => (
                    <div key={t.date} className="flex-1 flex flex-col items-center gap-1 group relative">
                      <motion.div
                        initial={{ height: 0 }}
                        animate={{ height: `${(t.revpar / maxTrendAdr) * 100}%` }}
                        transition={{ delay: i * 0.03, duration: 0.4 }}
                        className="w-full rounded-t bg-emerald-500 dark:bg-emerald-400 min-h-[4px]"
                      />
                      <div className="absolute -bottom-6 left-1/2 -translate-x-1/2 opacity-0 group-hover:opacity-100 transition-opacity bg-neutral-800 text-white dark:bg-white dark:text-neutral-950 text-[9px] rounded px-1.5 py-0.5 whitespace-nowrap z-10">
                        {formatCurrency(t.revpar)}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
              <div>
                <span className="text-[10px] font-semibold text-neutral-500 mb-1.5 block">Occupancy %</span>
                <div className="flex items-end gap-1.5 h-16">
                  {data.trends.map((t, i) => (
                    <div key={t.date} className="flex-1 flex flex-col items-center gap-1 group relative">
                      <motion.div
                        initial={{ height: 0 }}
                        animate={{ height: `${t.occupancy}%` }}
                        transition={{ delay: i * 0.03, duration: 0.4 }}
                        className={`w-full rounded-t min-h-[4px] ${occupancyColor(t.occupancy)}`}
                      />
                      <div className="absolute -bottom-6 left-1/2 -translate-x-1/2 opacity-0 group-hover:opacity-100 transition-opacity bg-neutral-800 text-white dark:bg-white dark:text-neutral-950 text-[9px] rounded px-1.5 py-0.5 whitespace-nowrap z-10">
                        {formatPercent(t.occupancy)}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* 30-Day Occupancy Heatmap */}
        <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-5 shadow-xs space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-bold uppercase tracking-wider text-neutral-400">30-Day Occupancy Heatmap</h2>
            <Calendar className="h-4 w-4 text-neutral-400" />
          </div>
          {data.heatmap.length === 0 ? (
            <p className="text-xs text-neutral-500 font-mono text-center py-8">No heatmap data</p>
          ) : (
            <div className="space-y-3">
              <div className="grid grid-cols-10 gap-1.5">
                {data.heatmap.map((d) => (
                  <div
                    key={d.date}
                    className={`aspect-square rounded-md ${occupancyColor(d.occupancy)} flex items-center justify-center group relative cursor-default`}
                  >
                    <span className="text-[8px] font-bold text-white drop-shadow-xs">
                      {new Date(d.date).getDate()}
                    </span>
                    <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-1 opacity-0 group-hover:opacity-100 transition-opacity bg-neutral-800 text-white dark:bg-white dark:text-neutral-950 text-[9px] rounded px-2 py-1 whitespace-nowrap z-10 pointer-events-none shadow-lg">
                      {formatDay(d.date)} — {formatPercent(d.occupancy)} ({d.booked}/{d.available} rooms)
                    </div>
                  </div>
                ))}
              </div>
              <div className="flex items-center gap-3 text-[9px] text-neutral-400 font-mono">
                <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded bg-rose-400" /> Critical</span>
                <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded bg-orange-400" /> Low</span>
                <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded bg-amber-400" /> Moderate</span>
                <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded bg-emerald-400" /> Good</span>
                <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded bg-emerald-500" /> High</span>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Forecasts & Recommendations */}
      <div className="grid gap-6 md:grid-cols-2">
        <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-5 shadow-xs space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-bold uppercase tracking-wider text-neutral-400">30-Day Demand Forecast</h2>
            <Sparkles className="h-4 w-4 text-neutral-400" />
          </div>
          {data.forecasts.length === 0 ? (
            <p className="text-xs text-neutral-500 font-mono text-center py-8">No forecast data</p>
          ) : (
            <div className="space-y-3 max-h-80 overflow-y-auto pr-1 scrollbar-thin">
              {data.forecasts.slice(0, 30).map((f, i) => (
                <motion.div
                  key={f.date}
                  initial={{ opacity: 0, x: -8 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: i * 0.02 }}
                  className="flex items-center gap-3 rounded-lg border border-neutral-100 dark:border-neutral-900 p-3"
                >
                  <div className="w-14 flex-shrink-0">
                    <span className="text-[11px] font-mono font-bold text-neutral-700 dark:text-neutral-300">{formatDay(f.date)}</span>
                  </div>
                  <div className="flex-1 space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-semibold">Occ. {formatPercent(f.predictedOccupancy)}</span>
                      <StatusBadge variant={demandLevelVariant(f.demandLevel)}>{f.demandLevel}</StatusBadge>
                    </div>
                    <div className="flex items-center justify-between text-[10px] text-neutral-400 font-mono">
                      <span>ADR {formatCurrency(f.predictedAdr)}</span>
                      <span>Range {formatCurrency(f.confidenceLow)}–{formatCurrency(f.confidenceHigh)}</span>
                    </div>
                    <div className="h-1 w-full bg-neutral-100 dark:bg-neutral-900 rounded-full overflow-hidden">
                      <div className="h-full bg-indigo-500 rounded-full" style={{ width: `${(f.predictedOccupancy / maxForecastOcc) * 100}%` }} />
                    </div>
                  </div>
                </motion.div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-5 shadow-xs space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-bold uppercase tracking-wider text-neutral-400">AI Pricing Recommendations</h2>
            <Sparkles className="h-4 w-4 text-amber-500" />
          </div>
          {data.recommendations.length === 0 ? (
            <p className="text-xs text-neutral-500 font-mono text-center py-8">No recommendations yet. AI will generate suggestions as data accumulates.</p>
          ) : (
            <div className="space-y-3 max-h-80 overflow-y-auto pr-1 scrollbar-thin">
              {data.recommendations.map((rec, i) => (
                <motion.div
                  key={rec.id}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: i * 0.04 }}
                  className="rounded-lg border border-indigo-100 dark:border-indigo-900/40 bg-indigo-50/50 dark:bg-indigo-950/20 p-4 space-y-3"
                >
                  <div className="flex items-start justify-between">
                    <div>
                      <span className="text-sm font-bold text-neutral-900 dark:text-white">{rec.roomTypeName}</span>
                      <span className="ml-2 text-[10px] text-neutral-400 font-mono">{formatDay(rec.date)}</span>
                    </div>
                    <StatusBadge variant="brand" showDot={false}>{Math.round(rec.confidence * 100)}% confidence</StatusBadge>
                  </div>
                  <div className="flex items-baseline gap-2">
                    <span className="text-lg font-bold text-indigo-600 dark:text-indigo-400">{formatCurrency(rec.recommendedRate)}</span>
                    <span className="text-xs text-neutral-400 font-mono line-through">{formatCurrency(rec.currentRate)}</span>
                    <span className={`text-[10px] font-bold ${rec.recommendedRate >= rec.currentRate ? 'text-emerald-600' : 'text-rose-500'}`}>
                      {rec.recommendedRate >= rec.currentRate ? '+' : ''}{formatCurrency(rec.recommendedRate - rec.currentRate)}
                    </span>
                  </div>
                  <p className="text-[10px] text-neutral-500 leading-relaxed">{rec.reasoning}</p>
                  {rec.factors.length > 0 && (
                    <div className="flex flex-wrap gap-1">
                      {rec.factors.map((f, fi) => (
                        <span key={fi} className="text-[8px] bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded px-1.5 py-0.5 font-mono text-neutral-500">
                          {f}
                        </span>
                      ))}
                    </div>
                  )}
                  <button
                    onClick={() => handleApplyRecommendation(rec.id)}
                    disabled={applyingId === rec.id}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white px-3 py-1.5 text-[10px] font-bold transition-colors"
                  >
                    {applyingId === rec.id ? <Loader2 className="h-3 w-3 animate-spin" /> : <Check className="h-3 w-3" />}
                    Apply Rate
                  </button>
                </motion.div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Dynamic Pricing Rules & Availability */}
      <div className="grid gap-6 md:grid-cols-2">
        <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-5 shadow-xs space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-bold uppercase tracking-wider text-neutral-400">Dynamic Pricing Rules</h2>
            <Settings className="h-4 w-4 text-neutral-400" />
          </div>
          {data.dynamicPricing.length === 0 ? (
            <p className="text-xs text-neutral-500 font-mono text-center py-8">No pricing rules configured</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-neutral-200 dark:border-neutral-800 text-neutral-400">
                    <th className="py-2 pr-3 font-semibold text-[10px] uppercase tracking-wider">Rule</th>
                    <th className="py-2 pr-3 font-semibold text-[10px] uppercase tracking-wider">Type</th>
                    <th className="py-2 pr-3 font-semibold text-[10px] uppercase tracking-wider">Adjustment</th>
                    <th className="py-2 pr-3 font-semibold text-[10px] uppercase tracking-wider">Priority</th>
                    <th className="py-2 font-semibold text-[10px] uppercase tracking-wider">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100 dark:divide-neutral-900">
                  {[...data.dynamicPricing].sort((a, b) => b.priority - a.priority).map((rule) => (
                    <tr key={rule.id} className="hover:bg-neutral-50/50 dark:hover:bg-neutral-900/10">
                      <td className="py-2.5 pr-3 font-semibold text-neutral-800 dark:text-neutral-200">{rule.name}</td>
                      <td className="py-2.5 pr-3 text-neutral-500">{rule.ruleType}</td>
                      <td className="py-2.5 pr-3 font-mono">
                        <span className={rule.adjustmentType === 'percentage' ? 'text-indigo-600 dark:text-indigo-400' : 'text-emerald-600 dark:text-emerald-400'}>
                          {rule.adjustmentType === 'percentage' ? `${rule.adjustmentValue}%` : formatCurrency(rule.adjustmentValue)}
                        </span>
                      </td>
                      <td className="py-2.5 pr-3 font-mono text-neutral-500">{rule.priority}</td>
                      <td className="py-2.5">
                        <button
                          onClick={() => handleToggleRule(rule.id, rule.isActive)}
                          className={`inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider transition-colors ${
                            rule.isActive
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-neutral-400 dark:text-neutral-500'
                          }`}
                        >
                          {rule.isActive ? <Check className="h-3 w-3" /> : <X className="h-3 w-3" />}
                          {rule.isActive ? 'Active' : 'Inactive'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-5 shadow-xs space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-bold uppercase tracking-wider text-neutral-400">Today&apos;s Availability</h2>
            <Bed className="h-4 w-4 text-neutral-400" />
          </div>
          {!todayEntry ? (
            <p className="text-xs text-neutral-500 font-mono text-center py-8">No availability data</p>
          ) : (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <span className="text-3xl font-bold tracking-tight text-neutral-800 dark:text-neutral-100">{todayAvailable}</span>
                <span className="text-xs text-neutral-400 font-mono">of {todayEntry.available} total rooms</span>
              </div>
              <div className="space-y-2">
                <div className="flex justify-between text-[11px] font-mono text-neutral-500">
                  <span>Booked: {todayEntry.booked} rooms</span>
                  <span>Available: {todayAvailable} rooms</span>
                </div>
                <div className="h-2 w-full bg-neutral-100 dark:bg-neutral-900 rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-500 ${occupancyColor(todayEntry.occupancy)}`}
                    style={{ width: `${todayEntry.occupancy}%` }}
                  />
                </div>
                <div className="flex justify-between text-[9px] text-neutral-400 font-mono">
                  <span>Occupancy {formatPercent(todayEntry.occupancy)}</span>
                  <span>Status: {occupancyLabel(todayEntry.occupancy)}</span>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2 pt-2 border-t border-neutral-100 dark:border-neutral-900">
                {data.heatmap.slice(-7).map((d) => (
                  <div key={d.date} className="text-center">
                    <span className="text-[8px] text-neutral-400 font-mono block">{new Date(d.date).toLocaleDateString('en-IN', { weekday: 'short' })}</span>
                    <span className="text-[10px] font-bold block">{d.available - d.booked}</span>
                    <span className="text-[8px] text-neutral-400">free</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}