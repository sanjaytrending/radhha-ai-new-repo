'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { useSession } from 'next-auth/react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  DollarSign, TrendingUp, TrendingDown, Calendar,
  Bed, BarChart3, Clock, Sparkles, Settings,
  Check, X, Loader2, RefreshCw, AlertTriangle,
  LineChart, PieChart, Download, Activity,
  Target, Zap, Users, Building2, ChevronDown,
  ChevronRight, Star, ExternalLink, Percent,
  Eye, EyeOff, MessageSquareQuote, FileSpreadsheet
} from 'lucide-react';
import MetricCard from '@/components/ui/MetricCard';
import StatusBadge from '@/components/ui/StatusBadge';

type TabId = 'overview' | 'pricing' | 'forecast' | 'competitor' | 'kpis' | 'pickup' | 'demand' | 'rules' | 'advisor' | 'reports';

const TABS: { id: TabId; label: string; icon: any }[] = [
  { id: 'overview', label: 'Dashboard', icon: BarChart3 },
  { id: 'pricing', label: 'Dynamic Pricing', icon: DollarSign },
  { id: 'forecast', label: 'Occupancy Forecast', icon: LineChart },
  { id: 'competitor', label: 'Competitor Intel', icon: Building2 },
  { id: 'kpis', label: 'Revenue KPIs', icon: Target },
  { id: 'pickup', label: 'Pickup Analysis', icon: Activity },
  { id: 'demand', label: 'Demand Forecast', icon: TrendingUp },
  { id: 'rules', label: 'Pricing Rules', icon: Settings },
  { id: 'advisor', label: 'AI Advisor', icon: Sparkles },
  { id: 'reports', label: 'Reports', icon: Download },
];

const formatCurrency = (n: number) =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(n);

const formatPercent = (n: number) => `${(n || 0).toFixed(1)}%`;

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

export default function RevenuePage() {
  const { data: session } = useSession();
  const hotelId = (session?.user as any)?.hotel_id;
  const [activeTab, setActiveTab] = useState<TabId>('overview');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [dashboardData, setDashboardData] = useState<any>(null);
  const [forecastData, setForecastData] = useState<any>(null);
  const [kpiData, setKpiData] = useState<any>(null);
  const [pickupData, setPickupData] = useState<any>(null);
  const [marketData, setMarketData] = useState<any>(null);
  const [adviceData, setAdviceData] = useState<any[]>([]);
  const [pricingRules, setPricingRules] = useState<any[]>([]);
  const [applyingId, setApplyingId] = useState<string | null>(null);

  const fetchAll = useCallback(async () => {
    if (!hotelId) return;
    setLoading(true);
    setError(null);
    try {
      const [dashRes, forecastRes, kpiRes, pickupRes, marketRes, adviceRes, rulesRes] = await Promise.all([
        fetch(`/api/revenue?days=30`),
        fetch('/api/revenue/occupancy-forecast?summary=true'),
        fetch('/api/revenue/kpis?period=monthly'),
        fetch('/api/revenue/pickup-analysis?days=30'),
        fetch('/api/revenue/competitor-pricing?type=market-analysis'),
        fetch('/api/revenue/revenue-advisor?status=active'),
        fetch('/api/revenue/pricing-rules'),
      ]);

      const dashJson = await dashRes.json();
      const forecastJson = await forecastRes.json();
      const kpiJson = await kpiRes.json();
      const pickupJson = await pickupRes.json();
      const marketJson = await marketRes.json();
      const adviceJson = await adviceRes.json();
      const rulesJson = await rulesRes.json();

      if (dashJson.success) setDashboardData(dashJson.data);
      if (forecastJson.success) setForecastData(forecastJson.data);
      if (kpiJson.success) setKpiData(kpiJson.data);
      if (pickupJson.success) setPickupData(pickupJson.data);
      if (marketJson.success) setMarketData(marketJson.data);
      if (adviceJson.success) setAdviceData(adviceJson.data);
      if (rulesJson.success) setPricingRules(rulesJson.data);
    } catch (err: any) {
      setError(err.message || 'Failed to load RMS data');
    } finally {
      setLoading(false);
    }
  }, [hotelId]);

  useEffect(() => { if (hotelId) fetchAll(); }, [fetchAll]);

  const handleApplyRecommendation = async (recId: string) => {
    try {
      setApplyingId(recId);
      const res = await fetch('/api/revenue', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'apply', recommendation_id: recId })
      });
      const json = await res.json();
      if (json.success) fetchAll();
    } catch (err: any) {
      console.error(err);
    } finally {
      setApplyingId(null);
    }
  };

  const handleGenerateAdvice = async () => {
    try {
      setLoading(true);
      const res = await fetch('/api/revenue/revenue-advisor', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'generate' })
      });
      const json = await res.json();
      if (json.success) {
        setAdviceData(json.data);
      }
    } catch (err: any) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  if (loading && !dashboardData) {
    return (
      <div className="flex h-96 items-center justify-center gap-2">
        <Loader2 className="h-5 w-5 animate-spin text-neutral-400" />
        <span className="text-xs text-neutral-500 font-medium">Loading Revenue Management System...</span>
      </div>
    );
  }

  const s = dashboardData?.summary || {};
  const todayEntry = dashboardData?.heatmap?.[dashboardData.heatmap.length - 1];

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between border-b border-neutral-200 dark:border-neutral-800 pb-5">
        <div>
          <h1 className="text-xl font-bold tracking-tight">Revenue Management System</h1>
          <p className="text-xs text-neutral-500 mt-0.5">AI-powered RMS — pricing, forecasting, competitor intel, and revenue optimization</p>
        </div>
        <div className="flex items-center gap-2">
          <StatusBadge variant={s.occupancy > 70 ? 'success' : s.occupancy > 40 ? 'warning' : 'neutral'}>
            {formatPercent(s.occupancy)} Occupied
          </StatusBadge>
          <button onClick={fetchAll} className="rounded-lg border border-neutral-200 dark:border-neutral-800 p-2 hover:bg-neutral-50 dark:hover:bg-neutral-900 transition-colors">
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-8">
        <MetricCard title="ADR" value={formatCurrency(s.adr ?? 0)} icon={TrendingUp} />
        <MetricCard title="RevPAR" value={formatCurrency(s.revpar ?? 0)} icon={BarChart3} />
        <MetricCard title="Occupancy" value={formatPercent(s.occupancy ?? 0)} icon={Bed} progressBar={{ percentage: s.occupancy ?? 0, colorClass: 'bg-indigo-500' }} />
        <MetricCard title="Revenue" value={formatCurrency(s.totalRevenue ?? 0)} icon={DollarSign} />
        <MetricCard title="Pickup" value={formatCurrency(s.pickup ?? 0)} icon={Activity} />
        <MetricCard title="GOPPAR" value={formatCurrency((s.gopdar ?? 0))} icon={Target} />
        <MetricCard title="Avg LOS" value={`${(s.avgLos ?? 0).toFixed(1)}d`} icon={Clock} />
        <MetricCard title="Forecast Occ" value={formatPercent(s.forecastOccupancy ?? 0)} icon={LineChart} />
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-1 border-b border-neutral-200 dark:border-neutral-800 pb-0.5">
        {TABS.map(tab => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={`flex items-center gap-1.5 px-3 py-2 text-[11px] font-bold rounded-t-lg transition-all ${
              activeTab === tab.id
                ? 'bg-white dark:bg-neutral-950 text-indigo-600 dark:text-indigo-400 border border-b-0 border-neutral-200 dark:border-neutral-800 -mb-px'
                : 'text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-300'
            }`}
          >
            <tab.icon className="h-3.5 w-3.5" />
            {tab.label}
          </button>
        ))}
      </div>

      {/* Tab Content */}
      <AnimatePresence mode="wait">
        {activeTab === 'overview' && renderOverview(dashboardData, fetchAll, handleApplyRecommendation, applyingId)}
        {activeTab === 'pricing' && renderDynamicPricing(hotelId, fetchAll)}
        {activeTab === 'forecast' && renderOccupancyForecast(forecastData)}
        {activeTab === 'competitor' && renderCompetitorIntel(marketData)}
        {activeTab === 'kpis' && renderKPIs(kpiData)}
        {activeTab === 'pickup' && renderPickupAnalysis(pickupData)}
        {activeTab === 'demand' && renderDemandForecast(hotelId)}
        {activeTab === 'rules' && renderPricingRules(pricingRules, fetchAll, hotelId)}
        {activeTab === 'advisor' && renderAdvisor(adviceData, handleGenerateAdvice, handleApplyRecommendation, applyingId)}
        {activeTab === 'reports' && renderReports(hotelId)}
      </AnimatePresence>
    </div>
  );
}

function renderOverview(data: any, fetchAll: any, handleApply: any, applyingId: string | null) {
  if (!data) return null;
  const { trends = [], heatmap = [], forecasts = [], recommendations = [], dynamicPricing = [] } = data;
  const maxTrendAdr = Math.max(...trends.map((t: any) => t.adr), 1);
  const maxForecastOcc = Math.max(...forecasts.map((f: any) => f.predictedOccupancy), 100);
  const todayEntry = heatmap[heatmap.length - 1];
  const todayAvailable = todayEntry ? todayEntry.available - todayEntry.booked : 0;

  return (
    <motion.div key="overview" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="space-y-6">
      <div className="grid gap-6 md:grid-cols-2">
        <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-5 shadow-xs space-y-4">
          <h2 className="text-xs font-bold uppercase tracking-wider text-neutral-400">7-Day ADR & RevPAR Trend</h2>
          {trends.length === 0 ? (
            <p className="text-xs text-neutral-500 font-mono text-center py-8">No trend data</p>
          ) : (
            <div className="space-y-4">
              <div>
                <span className="text-[10px] font-semibold text-neutral-500 mb-1.5 block">ADR</span>
                <div className="flex items-end gap-1.5 h-24">
                  {trends.map((t: any, i: number) => (
                    <div key={t.date} className="flex-1 flex flex-col items-center gap-1 group relative">
                      <motion.div initial={{ height: 0 }} animate={{ height: `${(t.adr / maxTrendAdr) * 100}%` }} transition={{ delay: i * 0.03, duration: 0.4 }} className="w-full rounded-t bg-indigo-500/80 dark:bg-indigo-400/80 min-h-[4px]" />
                      <span className="text-[8px] text-neutral-400 font-mono">{new Date(t.date).getDate()}</span>
                    </div>
                  ))}
                </div>
              </div>
              <div>
                <span className="text-[10px] font-semibold text-neutral-500 mb-1.5 block">RevPAR</span>
                <div className="flex items-end gap-1.5 h-20">
                  {trends.map((t: any, i: number) => (
                    <div key={t.date} className="flex-1 flex flex-col items-center gap-1 group relative">
                      <motion.div initial={{ height: 0 }} animate={{ height: `${(t.revpar / maxTrendAdr) * 100}%` }} transition={{ delay: i * 0.03, duration: 0.4 }} className="w-full rounded-t bg-emerald-500 dark:bg-emerald-400 min-h-[4px]" />
                    </div>
                  ))}
                </div>
              </div>
              <div>
                <span className="text-[10px] font-semibold text-neutral-500 mb-1.5 block">Occupancy %</span>
                <div className="flex items-end gap-1.5 h-16">
                  {trends.map((t: any, i: number) => (
                    <div key={t.date} className="flex-1 flex flex-col items-center gap-1 group relative">
                      <motion.div initial={{ height: 0 }} animate={{ height: `${t.occupancy}%` }} transition={{ delay: i * 0.03, duration: 0.4 }} className={`w-full rounded-t min-h-[4px] ${occupancyColor(t.occupancy)}`} />
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
        <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-5 shadow-xs space-y-4">
          <h2 className="text-xs font-bold uppercase tracking-wider text-neutral-400">30-Day Occupancy Heatmap</h2>
          {heatmap.length === 0 ? (
            <p className="text-xs text-neutral-500 font-mono text-center py-8">No heatmap data</p>
          ) : (
            <div className="space-y-3">
              <div className="grid grid-cols-10 gap-1.5">
                {heatmap.map((d: any) => (
                  <div key={d.date} className={`aspect-square rounded-md ${occupancyColor(d.occupancy)} flex items-center justify-center group relative cursor-default`}>
                    <span className="text-[8px] font-bold text-white drop-shadow-xs">{new Date(d.date).getDate()}</span>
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
      <div className="grid gap-6 md:grid-cols-2">
        <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-5 shadow-xs space-y-4">
          <h2 className="text-xs font-bold uppercase tracking-wider text-neutral-400">AI Pricing Recommendations</h2>
          {recommendations.length === 0 ? (
            <p className="text-xs text-neutral-500 font-mono text-center py-8">No recommendations yet</p>
          ) : (
            <div className="space-y-3 max-h-80 overflow-y-auto">
              {recommendations.slice(0, 10).map((rec: any, i: number) => (
                <motion.div key={rec.id} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.04 }}
                  className="rounded-lg border border-indigo-100 dark:border-indigo-900/40 bg-indigo-50/50 dark:bg-indigo-950/20 p-4 space-y-3">
                  <div className="flex items-start justify-between">
                    <div><span className="text-sm font-bold">{rec.roomTypeName}</span><span className="ml-2 text-[10px] text-neutral-400 font-mono">{formatDay(rec.date)}</span></div>
                    <StatusBadge variant="brand" showDot={false}>{Math.round(rec.confidence * 100)}%</StatusBadge>
                  </div>
                  <div className="flex items-baseline gap-2">
                    <span className="text-lg font-bold text-indigo-600 dark:text-indigo-400">{formatCurrency(rec.recommendedRate)}</span>
                    <span className="text-xs text-neutral-400 font-mono line-through">{formatCurrency(rec.currentRate)}</span>
                  </div>
                  <p className="text-[10px] text-neutral-500 leading-relaxed">{rec.reasoning}</p>
                  <button onClick={() => handleApply(rec.id)} disabled={applyingId === rec.id}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white px-3 py-1.5 text-[10px] font-bold">
                    {applyingId === rec.id ? <Loader2 className="h-3 w-3 animate-spin" /> : <Check className="h-3 w-3" />}
                    Apply Rate
                  </button>
                </motion.div>
              ))}
            </div>
          )}
        </div>
        <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-5 shadow-xs space-y-4">
          <h2 className="text-xs font-bold uppercase tracking-wider text-neutral-400">Today's Availability & Forecast</h2>
          {todayEntry ? (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <span className="text-3xl font-bold tracking-tight">{todayAvailable}</span>
                <span className="text-xs text-neutral-400 font-mono">of {todayEntry.available} rooms</span>
              </div>
              <div className="h-2 w-full bg-neutral-100 dark:bg-neutral-900 rounded-full overflow-hidden">
                <div className={`h-full rounded-full ${occupancyColor(todayEntry.occupancy)}`} style={{ width: `${todayEntry.occupancy}%` }} />
              </div>
            </div>
          ) : <p className="text-xs text-neutral-500 font-mono text-center py-8">No availability data</p>}
        </div>
      </div>
    </motion.div>
  );
}

function renderDynamicPricing(hotelId: string | undefined, fetchAll: any) {
  const [pricing, setPricing] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!hotelId) return;
    (async () => {
      try {
        const res = await fetch('/api/revenue/dynamic-pricing', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ days: 7 }) });
        const json = await res.json();
        if (json.success) setPricing(json.data || []);
      } catch (err) {} finally { setLoading(false); }
    })();
  }, [hotelId]);

  return (
    <motion.div key="pricing" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-bold">AI Dynamic Pricing Engine</h2>
        <button onClick={() => { setLoading(true); fetchAll(); }} className="text-xs text-indigo-500 font-bold">Refresh</button>
      </div>
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {loading ? Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-4 animate-pulse space-y-3">
            <div className="h-4 bg-neutral-200 dark:bg-neutral-800 rounded w-2/3" />
            <div className="h-8 bg-neutral-200 dark:bg-neutral-800 rounded w-1/2" />
            <div className="h-3 bg-neutral-200 dark:bg-neutral-800 rounded w-full" />
          </div>
        )) : pricing.length === 0 ? (
          <div className="col-span-full text-center py-12 text-xs text-neutral-500">No pricing recommendations generated yet. Data syncs after bookings start flowing.</div>
        ) : pricing.slice(0, 12).map((rec: any, i: number) => (
          <div key={`${rec.roomTypeId}-${rec.date}`} className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase text-neutral-500">{rec.roomTypeName}</span>
              <span className="text-[10px] text-neutral-400 font-mono">{formatDay(rec.date)}</span>
            </div>
            <div className="flex items-baseline gap-2">
              <span className="text-2xl font-bold">{formatCurrency(rec.recommendedRate)}</span>
              <span className="text-sm text-neutral-400 line-through">{formatCurrency(rec.currentRate)}</span>
            </div>
            <div className="flex items-center gap-2">
              <div className={`text-[10px] font-bold px-2 py-0.5 rounded ${rec.expectedRevenueIncrease > 0 ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400' : 'bg-rose-100 text-rose-700 dark:bg-rose-900/30 dark:text-rose-400'}`}>
                {rec.expectedRevenueIncrease > 0 ? '+' : ''}{rec.expectedRevenueIncrease.toFixed(1)}% Rev
              </div>
              <div className="text-[10px] text-neutral-400">Occ: {rec.occupancyImpact.toFixed(1)}%</div>
              <div className="text-[10px] text-indigo-500 font-bold">{rec.confidenceScore.toFixed(0)}% confidence</div>
            </div>
            <p className="text-[10px] text-neutral-500 leading-relaxed">{rec.reasoningSummary}</p>
            {rec.factors && rec.factors.length > 0 && (
              <div className="flex flex-wrap gap-1">
                {rec.factors.slice(0, 3).map((f: any, fi: number) => (
                  <span key={fi} className="text-[8px] bg-neutral-100 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded px-1.5 py-0.5 font-mono text-neutral-500">{f.name}</span>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>
    </motion.div>
  );
}

function renderOccupancyForecast(data: any) {
  const forecast = data?.curve || [];
  const summary = {
    today: data?.today, tomorrow: data?.tomorrow,
    day7: data?.day7, day14: data?.day14,
    day30: data?.day30, day60: data?.day60,
    day90: data?.day90, day180: data?.day180,
  };

  const forecastKeys = [
    { key: 'today', label: 'Today' },
    { key: 'tomorrow', label: 'Tomorrow' },
    { key: 'day7', label: '7 Days' },
    { key: 'day14', label: '14 Days' },
    { key: 'day30', label: '30 Days' },
    { key: 'day60', label: '60 Days' },
    { key: 'day90', label: '90 Days' },
    { key: 'day180', label: '180 Days' },
  ];

  return (
    <motion.div key="forecast" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="space-y-4">
      <h2 className="text-sm font-bold">Occupancy Forecast Summary</h2>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {forecastKeys.map(({ key, label }) => {
          const f = (summary as any)[key];
          return (
            <div key={key} className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-4 space-y-2">
              <span className="text-[10px] font-bold uppercase text-neutral-400">{label}</span>
              {f ? (
                <>
                  <div className="flex items-baseline gap-2">
                    <span className="text-2xl font-bold">{f.predictedOccupancy.toFixed(0)}%</span>
                    <span className="text-xs text-neutral-400">occ</span>
                  </div>
                  <div className="h-2 bg-neutral-100 dark:bg-neutral-900 rounded-full overflow-hidden">
                    <div className={`h-full rounded-full ${occupancyColor(f.predictedOccupancy)}`} style={{ width: `${f.predictedOccupancy}%` }} />
                  </div>
                  <div className="flex justify-between text-[10px] text-neutral-400">
                    <span>Best: {f.bestCase.toFixed(0)}%</span>
                    <span>Worst: {f.worstCase.toFixed(0)}%</span>
                  </div>
                  <div className="flex justify-between text-[9px] text-neutral-500 font-mono">
                    <span>{f.bookedRooms} booked</span>
                    <span>{f.unsoldRooms} unsold</span>
                    <span>{f.totalInventory} total</span>
                  </div>
                </>
              ) : (
                <p className="text-xs text-neutral-500 py-4">N/A</p>
              )}
            </div>
          );
        })}
      </div>
      {forecast.length > 0 && (
        <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-5 space-y-4">
          <h3 className="text-xs font-bold uppercase text-neutral-400">Occupancy Curve (Next 30 Days)</h3>
          <div className="flex items-end gap-1 h-32">
            {forecast.slice(0, 30).map((f: any, i: number) => (
              <div key={f.date} className="flex-1 flex flex-col items-center gap-1 group relative">
                <motion.div
                  initial={{ height: 0 }}
                  animate={{ height: `${f.predictedOccupancy}%` }}
                  transition={{ delay: i * 0.02, duration: 0.3 }}
                  className={`w-full rounded-t min-h-[4px] ${occupancyColor(f.predictedOccupancy)}`}
                />
                <div className="absolute -top-1 left-1/2 -translate-x-1/2 -translate-y-full opacity-0 group-hover:opacity-100 transition-opacity bg-neutral-800 text-white dark:bg-white dark:text-neutral-950 text-[9px] rounded px-1.5 py-0.5 whitespace-nowrap z-10">
                  {formatPercent(f.predictedOccupancy)} ±{f.confidence > 0 ? (100 - f.confidence).toFixed(0) : 'N/A'}%
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </motion.div>
  );
}

function renderCompetitorIntel(data: any) {
  if (!data) return <div className="text-center py-12 text-xs text-neutral-500">No competitor data. Add competitors in settings.</div>;
  const { competitors = [], cheapestCompetitor, mostExpensiveCompetitor, marketAverage, suggestedAdjustment } = data;

  return (
    <motion.div key="competitor" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="space-y-4">
      <h2 className="text-sm font-bold">Competitor Pricing Intelligence</h2>
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/40 bg-emerald-50/50 dark:bg-emerald-950/20 p-4 space-y-1">
          <span className="text-[10px] font-bold uppercase text-emerald-600 dark:text-emerald-400">Cheapest</span>
          <span className="text-lg font-bold block">{cheapestCompetitor?.name || 'N/A'}</span>
          <span className="text-xs text-neutral-500">{cheapestCompetitor?.rate ? formatCurrency(cheapestCompetitor.rate) : ''}</span>
        </div>
        <div className="rounded-xl border border-rose-200 dark:border-rose-900/40 bg-rose-50/50 dark:bg-rose-950/20 p-4 space-y-1">
          <span className="text-[10px] font-bold uppercase text-rose-600 dark:text-rose-400">Most Expensive</span>
          <span className="text-lg font-bold block">{mostExpensiveCompetitor?.name || 'N/A'}</span>
          <span className="text-xs text-neutral-500">{mostExpensiveCompetitor?.rate ? formatCurrency(mostExpensiveCompetitor.rate) : ''}</span>
        </div>
        <div className="rounded-xl border border-indigo-200 dark:border-indigo-900/40 bg-indigo-50/50 dark:bg-indigo-950/20 p-4 space-y-1">
          <span className="text-[10px] font-bold uppercase text-indigo-600 dark:text-indigo-400">Market Average</span>
          <span className="text-lg font-bold block">{formatCurrency(marketAverage || 0)}</span>
          <span className="text-xs text-neutral-500">Suggested adjustment: {suggestedAdjustment > 0 ? '+' : ''}{suggestedAdjustment?.toFixed(1)}%</span>
        </div>
      </div>
      {competitors.length > 0 && (
        <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-5">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-neutral-200 dark:border-neutral-800 text-neutral-400">
                <th className="py-2 pr-3 font-semibold text-[10px] uppercase">Competitor</th>
                <th className="py-2 pr-3 font-semibold text-[10px] uppercase">Category</th>
                <th className="py-2 pr-3 font-semibold text-[10px] uppercase">Rate</th>
                <th className="py-2 pr-3 font-semibold text-[10px] uppercase">Weekend</th>
                <th className="py-2 pr-3 font-semibold text-[10px] uppercase">Festival</th>
                <th className="py-2 pr-3 font-semibold text-[10px] uppercase">OTA</th>
                <th className="py-2 font-semibold text-[10px] uppercase">Diff</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100 dark:divide-neutral-900">
              {competitors.map((c: any, i: number) => (
                <tr key={i} className="hover:bg-neutral-50/50 dark:hover:bg-neutral-900/10">
                  <td className="py-2.5 pr-3 font-semibold">{c.competitorName}</td>
                  <td className="py-2.5 pr-3 text-neutral-500">{c.roomCategory}</td>
                  <td className="py-2.5 pr-3 font-mono font-bold">{formatCurrency(c.competitorRate)}</td>
                  <td className="py-2.5 pr-3 font-mono">{c.weekendPrice ? formatCurrency(c.weekendPrice) : '-'}</td>
                  <td className="py-2.5 pr-3 font-mono">{c.festivalPrice ? formatCurrency(c.festivalPrice) : '-'}</td>
                  <td className="py-2.5 pr-3 font-mono">{c.otaRate ? formatCurrency(c.otaRate) : '-'}</td>
                  <td className="py-2.5 font-mono">
                    <span className={c.priceDifference > 0 ? 'text-rose-500' : c.priceDifference < 0 ? 'text-emerald-500' : 'text-neutral-400'}>
                      {c.priceDifference > 0 ? '+' : ''}{formatCurrency(c.priceDifference)}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </motion.div>
  );
}

function renderKPIs(data: any) {
  if (!data) return <div className="text-center py-12 text-xs text-neutral-500">No KPI data available</div>;

  const kpiItems = [
    { label: 'ADR', value: formatCurrency(data.adr), icon: TrendingUp, color: 'text-indigo-500' },
    { label: 'RevPAR', value: formatCurrency(data.revpar), icon: BarChart3, color: 'text-emerald-500' },
    { label: 'GOPPAR', value: formatCurrency(data.gopdar), icon: Target, color: 'text-purple-500' },
    { label: 'Occupancy', value: formatPercent(data.occupancy), icon: Bed, color: 'text-amber-500' },
    { label: 'Avg LOS', value: `${data.avgLengthOfStay.toFixed(1)} days`, icon: Clock, color: 'text-blue-500' },
    { label: 'Lead Time', value: `${data.bookingLeadTime.toFixed(1)} days`, icon: Calendar, color: 'text-cyan-500' },
    { label: 'Rev/Guest', value: formatCurrency(data.revenuePerGuest), icon: Users, color: 'text-rose-500' },
    { label: 'Cancellation Rate', value: formatPercent(data.cancellationRate), icon: X, color: 'text-red-500' },
    { label: 'No-Show Rate', value: formatPercent(data.noShowRate), icon: EyeOff, color: 'text-orange-500' },
    { label: 'Upgrade Revenue', value: formatCurrency(data.upgradeRevenue), icon: TrendingUp, color: 'text-violet-500' },
    { label: 'Ancillary Revenue', value: formatCurrency(data.ancillaryRevenue), icon: DollarSign, color: 'text-pink-500' },
    { label: 'Total Revenue', value: formatCurrency(data.totalRevenue), icon: DollarSign, color: 'text-emerald-600' },
  ];

  return (
    <motion.div key="kpis" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="space-y-4">
      <h2 className="text-sm font-bold">Revenue KPIs — {data.period}</h2>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {kpiItems.map((kpi, i) => (
          <div key={i} className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-4 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold uppercase text-neutral-400">{kpi.label}</span>
              <kpi.icon className={`h-4 w-4 ${kpi.color}`} />
            </div>
            <span className="text-xl font-bold">{kpi.value}</span>
          </div>
        ))}
      </div>
      {data.revenuePerRoomType && Object.keys(data.revenuePerRoomType).length > 0 && (
        <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-5 space-y-3">
          <h3 className="text-xs font-bold uppercase text-neutral-400">Revenue by Room Type</h3>
          <div className="space-y-2">
            {Object.entries(data.revenuePerRoomType).map(([name, rev]: [string, any]) => (
              <div key={name} className="flex items-center gap-3">
                <span className="w-32 text-xs font-semibold">{name}</span>
                <div className="flex-1 h-2 bg-neutral-100 dark:bg-neutral-900 rounded-full overflow-hidden">
                  <div className="h-full bg-indigo-500 rounded-full" style={{ width: `${(rev / data.totalRevenue) * 100}%` }} />
                </div>
                <span className="text-xs font-mono text-neutral-500 w-24 text-right">{formatCurrency(rev)}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </motion.div>
  );
}

function renderPickupAnalysis(data: any) {
  if (!data) return <div className="text-center py-12 text-xs text-neutral-500">No pickup data available</div>;
  const { daily = [], weekly = [], monthly = [] } = data;
  const latest = daily[daily.length - 1];

  return (
    <motion.div key="pickup" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="space-y-4">
      <h2 className="text-sm font-bold">Booking Pickup Analysis</h2>
      {latest && (
        <div className="grid gap-3 sm:grid-cols-4">
          <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-4">
            <span className="text-[10px] font-bold uppercase text-neutral-400">New Reservations</span>
            <span className="text-2xl font-bold block">{latest.newReservations}</span>
          </div>
          <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-4">
            <span className="text-[10px] font-bold uppercase text-neutral-400">Cancellations</span>
            <span className="text-2xl font-bold block text-rose-500">{latest.cancellations}</span>
          </div>
          <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-4">
            <span className="text-[10px] font-bold uppercase text-neutral-400">Net Pickup</span>
            <span className={`text-2xl font-bold block ${latest.netPickup >= 0 ? 'text-emerald-500' : 'text-rose-500'}`}>{latest.netPickup >= 0 ? '+' : ''}{latest.netPickup}</span>
          </div>
          <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-4">
            <span className="text-[10px] font-bold uppercase text-neutral-400">Pickup Revenue</span>
            <span className="text-2xl font-bold block">{formatCurrency(latest.pickupRevenue)}</span>
          </div>
        </div>
      )}
      {daily.length > 0 && (
        <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-5">
          <h3 className="text-xs font-bold uppercase text-neutral-400 mb-4">Daily Pickup Trend</h3>
          <div className="flex items-end gap-1.5 h-24">
            {daily.map((d: any, i: number) => {
              const maxPickup = Math.max(...daily.map((x: any) => x.netPickup), 1);
              const isPositive = d.netPickup >= 0;
              return (
                <div key={d.date} className="flex-1 flex flex-col items-center gap-1 group relative">
                  <motion.div
                    initial={{ height: 0 }}
                    animate={{ height: `${Math.abs(d.netPickup) / maxPickup * 100}%` }}
                    className={`w-full rounded-t min-h-[2px] ${isPositive ? 'bg-emerald-400' : 'bg-rose-400'}`}
                  />
                  <span className="text-[7px] text-neutral-400 font-mono">{new Date(d.date).getDate()}</span>
                </div>
              );
            })}
          </div>
          <div className="flex items-center gap-4 mt-3 text-[9px] text-neutral-400">
            <span className="flex items-center gap-1"><span className="h-2 w-2 rounded bg-emerald-400" /> Net Positive</span>
            <span className="flex items-center gap-1"><span className="h-2 w-2 rounded bg-rose-400" /> Net Negative</span>
          </div>
        </div>
      )}
    </motion.div>
  );
}

function renderDemandForecast(hotelId: string | undefined) {
  const [demand, setDemand] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!hotelId) return;
    (async () => {
      try {
        const res = await fetch('/api/revenue/demand-forecast?days=14');
        const json = await res.json();
        if (json.success) setDemand(json.data || []);
      } catch (err) {} finally { setLoading(false); }
    })();
  }, [hotelId]);

  const highDemand = demand.filter(d => d.demandLevel === 'high').length;
  const mediumDemand = demand.filter(d => d.demandLevel === 'medium').length;
  const lowDemand = demand.filter(d => d.demandLevel === 'low').length;

  return (
    <motion.div key="demand" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="space-y-4">
      <h2 className="text-sm font-bold">Demand Forecasting (14 Days)</h2>
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/40 bg-emerald-50/50 dark:bg-emerald-950/20 p-4">
          <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400">High Demand Days</span>
          <span className="text-2xl font-bold block">{highDemand}</span>
        </div>
        <div className="rounded-xl border border-amber-200 dark:border-amber-900/40 bg-amber-50/50 dark:bg-amber-950/20 p-4">
          <span className="text-xs font-bold text-amber-600 dark:text-amber-400">Medium Demand Days</span>
          <span className="text-2xl font-bold block">{mediumDemand}</span>
        </div>
        <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-4">
          <span className="text-xs font-bold text-neutral-400">Low Demand Days</span>
          <span className="text-2xl font-bold block">{lowDemand}</span>
        </div>
      </div>
      {demand.length > 0 && (
        <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-5 space-y-3">
          {demand.map((d: any, i: number) => (
            <motion.div key={d.date} initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.02 }}
              className="flex items-center gap-3 rounded-lg border border-neutral-100 dark:border-neutral-900 p-3">
              <div className="w-14 flex-shrink-0">
                <span className="text-[11px] font-mono font-bold text-neutral-700 dark:text-neutral-300">{formatDay(d.date)}</span>
              </div>
              <div className="flex-1 space-y-1">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-semibold">Occ. {formatPercent(d.predictedOccupancy)} | ADR {formatCurrency(d.predictedAdr)}</span>
                  <StatusBadge variant={d.demandLevel === 'high' ? 'success' : d.demandLevel === 'medium' ? 'warning' : 'neutral'}>
                    {d.demandLevel}
                  </StatusBadge>
                </div>
                {d.reasoning && <p className="text-[9px] text-neutral-500 leading-relaxed">{d.reasoning}</p>}
              </div>
            </motion.div>
          ))}
        </div>
      )}
    </motion.div>
  );
}

function renderPricingRules(rules: any[], fetchAll: any, hotelId: string | undefined) {
  const [evaluated, setEvaluated] = useState<any[]>([]);
  const [evalLoading, setEvalLoading] = useState(false);

  const runEvaluation = async () => {
    if (!hotelId) return;
    setEvalLoading(true);
    try {
      const res = await fetch('/api/revenue/pricing-rules?evaluate=true');
      const json = await res.json();
      if (json.success) setEvaluated(json.data || []);
    } catch (err) {} finally { setEvalLoading(false); }
  };

  const toggleRule = async (ruleId: string, current: boolean) => {
    await fetch('/api/revenue/pricing-rules', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'toggle', ruleId, isActive: !current })
    });
    fetchAll();
  };

  return (
    <motion.div key="rules" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-bold">Intelligent Pricing Rules</h2>
        <div className="flex gap-2">
          <button onClick={runEvaluation} className="text-xs px-3 py-1.5 rounded-lg border border-neutral-200 dark:border-neutral-800 font-semibold">
            {evalLoading ? <Loader2 className="h-3 w-3 animate-spin inline" /> : null} Evaluate Rules
          </button>
        </div>
      </div>
      {evaluated.length > 0 && (
        <div className="rounded-xl border border-indigo-200 dark:border-indigo-900/40 bg-indigo-50/50 dark:bg-indigo-950/20 p-4">
          <span className="text-[10px] font-bold uppercase text-indigo-600 dark:text-indigo-400">Active Rules Today</span>
          <div className="flex flex-wrap gap-2 mt-2">
            {evaluated.map((r: any) => (
              <span key={r.id} className="text-[10px] bg-white dark:bg-neutral-900 border border-indigo-200 dark:border-indigo-800 rounded px-2 py-1 font-semibold">
                {r.name} ({r.adjustmentType === 'percentage_increase' ? '+' : ''}{r.adjustmentValue}{r.adjustmentType.includes('percentage') ? '%' : ''})
              </span>
            ))}
          </div>
        </div>
      )}
      {rules.length === 0 ? (
        <div className="text-center py-12 text-xs text-neutral-500">No pricing rules configured. Create rules for weekend, seasonal, or event-based pricing.</div>
      ) : (
        <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-5">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-neutral-200 dark:border-neutral-800 text-neutral-400">
                <th className="py-2 pr-3 font-semibold text-[10px] uppercase">Name</th>
                <th className="py-2 pr-3 font-semibold text-[10px] uppercase">Type</th>
                <th className="py-2 pr-3 font-semibold text-[10px] uppercase">Adjustment</th>
                <th className="py-2 pr-3 font-semibold text-[10px] uppercase">Priority</th>
                <th className="py-2 pr-3 font-semibold text-[10px] uppercase">Dates</th>
                <th className="py-2 font-semibold text-[10px] uppercase">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100 dark:divide-neutral-900">
              {rules.map((rule: any) => (
                <tr key={rule.id} className="hover:bg-neutral-50/50 dark:hover:bg-neutral-900/10">
                  <td className="py-2.5 pr-3 font-semibold">{rule.name}</td>
                  <td className="py-2.5 pr-3 text-neutral-500">{rule.ruleType}</td>
                  <td className="py-2.5 pr-3 font-mono font-bold text-indigo-600 dark:text-indigo-400">
                    {rule.adjustmentType.includes('percentage') ? `${rule.adjustmentValue}%` : formatCurrency(rule.adjustmentValue)}
                  </td>
                  <td className="py-2.5 pr-3 font-mono text-neutral-500">{rule.priority}</td>
                  <td className="py-2.5 pr-3 text-[10px] text-neutral-500">
                    {rule.startDate || rule.endDate ? `${rule.startDate || '...'} → ${rule.endDate || '...'}` : 'Always'}
                  </td>
                  <td className="py-2.5">
                    <button onClick={() => toggleRule(rule.id, rule.isActive)}
                      className={`text-[10px] font-bold uppercase ${rule.isActive ? 'text-emerald-600' : 'text-neutral-400'}`}>
                      {rule.isActive ? 'Active' : 'Inactive'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </motion.div>
  );
}

function renderAdvisor(advice: any[], handleGenerate: any, handleApply: any, applyingId: string | null) {
  return (
    <motion.div key="advisor" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-bold">AI Revenue Advisor</h2>
        <button onClick={handleGenerate} className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 text-xs font-bold">
          <Sparkles className="h-3.5 w-3.5" /> Generate Recommendations
        </button>
      </div>
      {advice.length === 0 ? (
        <div className="text-center py-12 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950">
          <Sparkles className="h-8 w-8 text-neutral-300 mx-auto mb-3" />
          <p className="text-xs text-neutral-500">No AI recommendations yet. Click "Generate Recommendations" to analyze revenue data.</p>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {advice.map((a: any, i: number) => (
            <motion.div key={a.id || i} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.03 }}
              className={`rounded-xl border p-5 space-y-3 ${
                a.priority === 'critical' ? 'border-rose-200 dark:border-rose-900/40 bg-rose-50/50 dark:bg-rose-950/20' :
                a.priority === 'high' ? 'border-amber-200 dark:border-amber-900/40 bg-amber-50/50 dark:bg-amber-950/20' :
                'border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950'
              }`}>
              <div className="flex items-start justify-between">
                <div className="flex items-center gap-2">
                  <StatusBadge variant={a.priority === 'critical' ? 'error' : a.priority === 'high' ? 'warning' : 'info'}>{a.priority}</StatusBadge>
                  <span className="text-[10px] font-mono text-neutral-400 uppercase">{a.recommendationType}</span>
                </div>
                <span className="text-[10px] text-indigo-500 font-bold">{a.confidenceScore.toFixed(0)}% confidence</span>
              </div>
              <h3 className="text-sm font-bold">{a.title}</h3>
              <p className="text-xs text-neutral-500 leading-relaxed">{a.description}</p>
              {a.reasoning && (
                <div className="rounded-lg bg-neutral-50 dark:bg-neutral-900 p-3 border border-neutral-100 dark:border-neutral-800">
                  <span className="text-[10px] font-bold text-neutral-400 uppercase block mb-1">AI Reasoning</span>
                  <p className="text-[10px] text-neutral-600 dark:text-neutral-400 leading-relaxed">{a.reasoning}</p>
                </div>
              )}
              <div className="flex items-center gap-3 text-xs">
                {a.expectedRevenueImpact ? (
                  <div className="flex items-center gap-1">
                    <TrendingUp className="h-3 w-3 text-emerald-500" />
                    <span className="text-emerald-600 dark:text-emerald-400 font-bold">{formatCurrency(a.expectedRevenueImpact)}</span>
                  </div>
                ) : null}
                {a.suggestedRate ? (
                  <div className="flex items-center gap-1">
                    <DollarSign className="h-3 w-3 text-indigo-500" />
                    <span className="font-bold">{formatCurrency(a.suggestedRate)}</span>
                    {a.currentRate ? <span className="text-neutral-400 line-through text-[10px]">{formatCurrency(a.currentRate)}</span> : null}
                  </div>
                ) : null}
              </div>
            </motion.div>
          ))}
        </div>
      )}
    </motion.div>
  );
}

function renderReports(hotelId: string | undefined) {
  const [history, setHistory] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);

  useEffect(() => {
    if (!hotelId) return;
    (async () => {
      try {
        const res = await fetch('/api/revenue/reports?type=history&limit=10');
        const json = await res.json();
        if (json.success) setHistory(json.data || []);
      } catch (err) {} finally { setLoading(false); }
    })();
  }, [hotelId]);

  const generateReport = async (reportType: string) => {
    if (!hotelId) return;
    setGenerating(true);
    try {
      const endDate = new Date().toISOString().slice(0, 10);
      const startDate = new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10);
      const res = await fetch('/api/revenue/reports', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'generate', reportType, format: 'csv', startDate, endDate })
      });
      const json = await res.json();
      if (json.success && json.csvContent) {
        const blob = new Blob([json.csvContent], { type: 'text/csv' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${reportType}-report.csv`;
        a.click();
        URL.revokeObjectURL(url);
      }
    } catch (err) {} finally { setGenerating(false); }
  };

  const reportTypes = [
    { id: 'revenue', label: 'Revenue Report', icon: DollarSign },
    { id: 'occupancy', label: 'Occupancy Report', icon: Bed },
    { id: 'adr', label: 'ADR Report', icon: TrendingUp },
    { id: 'revpar', label: 'RevPAR Report', icon: BarChart3 },
    { id: 'pickup', label: 'Pickup Report', icon: Activity },
    { id: 'forecast', label: 'Forecast Report', icon: LineChart },
    { id: 'channel_revenue', label: 'Channel Revenue', icon: PieChart },
    { id: 'competitor_comparison', label: 'Competitor Comparison', icon: Building2 },
    { id: 'kpi_summary', label: 'KPI Summary', icon: Target },
  ];

  return (
    <motion.div key="reports" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="space-y-4">
      <h2 className="text-sm font-bold">Reports & Export</h2>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {reportTypes.map(rt => (
          <button key={rt.id} onClick={() => generateReport(rt.id)} disabled={generating}
            className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-4 hover:bg-neutral-50 dark:hover:bg-neutral-900 transition-colors text-left space-y-2 disabled:opacity-50">
            <rt.icon className="h-5 w-5 text-indigo-500" />
            <span className="text-sm font-bold block">{rt.label}</span>
            <span className="text-[10px] text-neutral-400">Download CSV</span>
          </button>
        ))}
      </div>
      {history.length > 0 && (
        <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-5 space-y-3">
          <h3 className="text-xs font-bold uppercase text-neutral-400">Recent Reports</h3>
          <div className="space-y-2">
            {history.map((r: any) => (
              <div key={r.id} className="flex items-center justify-between py-2 border-b border-neutral-100 dark:border-neutral-900 last:border-0">
                <div>
                  <span className="text-xs font-semibold">{r.report_type}</span>
                  <span className="text-[10px] text-neutral-400 ml-2">.{r.format}</span>
                </div>
                <span className="text-[10px] text-neutral-400 font-mono">
                  {r.generated_at ? new Date(r.generated_at).toLocaleDateString() : 'Just now'}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </motion.div>
  );
}
