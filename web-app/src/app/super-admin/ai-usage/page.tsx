'use client';

import React, { useState, useEffect } from 'react';
import {
  Bot,
  RefreshCw,
  Clock,
  DollarSign,
  Cpu,
  AlertTriangle,
  ArrowUpRight,
  TrendingUp,
  BarChart3,
  Zap,
  Layers,
} from 'lucide-react';

interface DailyPoint {
  date: string;
  requests: number;
  tokens: number;
  cost: number;
}

interface ProviderCost {
  provider: string;
  requests: number;
  totalCost: number;
}

interface TopHotel {
  hotelId: string;
  requests: number;
  tokens: number;
  cost: number;
}

interface TopModel {
  model: string;
  requests: number;
  tokens: number;
  avgLatencyMs: number;
}

interface AIData {
  totals: {
    totalRequests: number;
    promptTokens: number;
    completionTokens: number;
    avgLatencyMs: number;
    failureCount: number;
    retryCount: number;
    fallbackCount: number;
  };
  costByProvider: ProviderCost[];
  topHotels: TopHotel[];
  topModels: TopModel[];
  dailyUsage: DailyPoint[];
}

function BarChartCSS({ data, color = 'bg-neutral-900 dark:bg-white', height = 60 }: { data: { label: string; value: number }[]; color?: string; height?: number }) {
  const max = Math.max(...data.map(d => d.value), 1);
  return (
    <div className="flex items-end gap-1.5" style={{ height }}>
      {data.slice(0, 14).map((d, i) => (
        <div key={i} className="flex-1 flex flex-col items-center gap-1 group relative">
          <div className="w-full rounded-t transition-all duration-300" style={{ height: `${(d.value / max) * (height - 16)}px` }}>
            <div className={`w-full h-full rounded-t ${color}`} style={{ opacity: 0.3 + (d.value / max) * 0.7 }} />
          </div>
          <span className="text-[7px] text-neutral-400 truncate w-full text-center">{d.label}</span>
        </div>
      ))}
    </div>
  );
}

export default function AIUsageDashboard() {
  const [data, setData] = useState<AIData | null>(null);
  const [loading, setLoading] = useState(true);
  const [lastRefreshed, setLastRefreshed] = useState<Date>(new Date());

  const fetchData = async () => {
    try {
      const res = await fetch('/api/super-admin/ai-usage');
      if (!res.ok) throw new Error('Failed to fetch AI usage');
      const json = await res.json();
      setData(json.data);
      setLastRefreshed(new Date());
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
    const interval = setInterval(fetchData, 60000);
    return () => clearInterval(interval);
  }, []);

  if (loading) {
    return (
      <div className="flex h-[60vh] items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <RefreshCw className="h-8 w-8 animate-spin text-neutral-400" />
          <p className="text-sm text-neutral-500">Loading AI usage telemetry...</p>
        </div>
      </div>
    );
  }

  if (!data) return null;

  const totalTokens = data.totals.promptTokens + data.totals.completionTokens;
  const providerData = data.costByProvider.map(p => ({
    label: p.provider,
    value: Math.round(p.totalCost * 100),
  }));
  const maxProvider = Math.max(...providerData.map(p => p.value), 1);

  const dailyLabels = data.dailyUsage.slice(-14).map(d => ({
    label: new Date(d.date).toLocaleDateString(undefined, { weekday: 'short' }),
    value: d.requests,
  }));

  return (
    <div className="space-y-8 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">AI Usage Dashboard</h2>
          <p className="text-sm text-neutral-500 dark:text-neutral-400">Aggregated AI provider usage, costs, and performance across the platform.</p>
        </div>
        <span className="flex items-center gap-1.5 text-xs text-neutral-400 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 px-3 py-1.5 rounded-lg shadow-2xs font-medium">
          <Clock className="h-3.5 w-3.5" />
          Updated {lastRefreshed.toLocaleTimeString()}
        </span>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 shadow-2xs">
          <p className="text-xs font-semibold text-neutral-400">Total Requests</p>
          <p className="text-2xl font-bold mt-1 text-neutral-900 dark:text-white">{data.totals.totalRequests.toLocaleString()}</p>
          <p className="text-[10px] text-neutral-400 mt-0.5">All-time platform</p>
        </div>
        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 shadow-2xs">
          <p className="text-xs font-semibold text-neutral-400">Total Tokens</p>
          <p className="text-2xl font-bold mt-1 text-neutral-900 dark:text-white">{totalTokens.toLocaleString()}</p>
          <p className="text-[10px] text-neutral-400 mt-0.5">Prompt + Completion</p>
        </div>
        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 shadow-2xs">
          <p className="text-xs font-semibold text-neutral-400">Avg Latency</p>
          <p className="text-2xl font-bold mt-1 text-neutral-900 dark:text-white">{data.totals.avgLatencyMs}ms</p>
          <p className="text-[10px] text-neutral-400 mt-0.5">Response time</p>
        </div>
        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 shadow-2xs">
          <p className="text-xs font-semibold text-neutral-400">Failures</p>
          <p className={`text-2xl font-bold mt-1 ${data.totals.failureCount > 100 ? 'text-rose-600' : 'text-neutral-900 dark:text-white'}`}>{data.totals.failureCount.toLocaleString()}</p>
          <p className="text-[10px] text-neutral-400 mt-0.5">Failed requests</p>
        </div>
      </div>

      {/* Cost by Provider + Stats */}
      <div className="grid lg:grid-cols-2 gap-6">
        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl p-6 shadow-2xs">
          <div className="flex items-center gap-2 mb-4">
            <DollarSign className="h-4 w-4 text-neutral-400" />
            <h3 className="text-sm font-bold text-neutral-900 dark:text-white">Cost by Provider</h3>
          </div>
          <div className="space-y-3">
            {data.costByProvider.map((p, i) => (
              <div key={i} className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="font-semibold capitalize text-neutral-700 dark:text-neutral-300">{p.provider}</span>
                  <span className="font-mono text-neutral-500">${p.totalCost.toFixed(4)}</span>
                </div>
                <div className="h-1.5 w-full bg-neutral-100 dark:bg-neutral-800 rounded-full overflow-hidden">
                  <div className="h-full bg-neutral-900 dark:bg-white rounded-full transition-all" style={{ width: `${(p.totalCost / Math.max(...data.costByProvider.map(x => x.totalCost), 0.01)) * 100}%` }} />
                </div>
                <p className="text-[9px] text-neutral-400">{p.requests.toLocaleString()} requests</p>
              </div>
            ))}
            {data.costByProvider.length === 0 && <p className="text-xs text-neutral-400">No provider cost data</p>}
          </div>
        </div>

        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl p-6 shadow-2xs">
          <div className="flex items-center gap-2 mb-4">
            <AlertTriangle className="h-4 w-4 text-neutral-400" />
            <h3 className="text-sm font-bold text-neutral-900 dark:text-white">Errors & Retries</h3>
          </div>
          <div className="grid grid-cols-3 gap-4">
            <div className="bg-neutral-50 dark:bg-neutral-800/40 rounded-xl p-3 text-center">
              <p className="text-[10px] text-neutral-400 font-semibold">Retries</p>
              <p className="text-lg font-extrabold text-amber-600">{data.totals.retryCount}</p>
            </div>
            <div className="bg-neutral-50 dark:bg-neutral-800/40 rounded-xl p-3 text-center">
              <p className="text-[10px] text-neutral-400 font-semibold">Fallbacks</p>
              <p className="text-lg font-extrabold text-blue-600">{data.totals.fallbackCount}</p>
            </div>
            <div className="bg-neutral-50 dark:bg-neutral-800/40 rounded-xl p-3 text-center">
              <p className="text-[10px] text-neutral-400 font-semibold">Failures</p>
              <p className="text-lg font-extrabold text-rose-600">{data.totals.failureCount}</p>
            </div>
          </div>
          <div className="mt-4 space-y-1">
            <p className="text-[10px] text-neutral-400 flex items-center gap-1">
              <Zap className="h-3 w-3" /> Prompt Tokens: <strong>{data.totals.promptTokens.toLocaleString()}</strong>
            </p>
            <p className="text-[10px] text-neutral-400 flex items-center gap-1">
              <Layers className="h-3 w-3" /> Completion Tokens: <strong>{data.totals.completionTokens.toLocaleString()}</strong>
            </p>
            <p className="text-[10px] text-neutral-400 flex items-center gap-1">
              <Cpu className="h-3 w-3" /> Avg Latency: <strong>{data.totals.avgLatencyMs}ms</strong>
            </p>
          </div>
        </div>
      </div>

      {/* Daily Usage Trend */}
      <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl p-6 shadow-2xs">
        <div className="flex items-center gap-2 mb-4">
          <TrendingUp className="h-4 w-4 text-neutral-400" />
          <h3 className="text-sm font-bold text-neutral-900 dark:text-white">Daily Requests (14 days)</h3>
        </div>
        <div className="h-28">
          <BarChartCSS data={dailyLabels} color="bg-blue-500" height={100} />
        </div>
      </div>

      {/* Top Hotels + Top Models */}
      <div className="grid lg:grid-cols-2 gap-6">
        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl p-6 shadow-2xs">
          <div className="flex items-center gap-2 mb-4">
            <BarChart3 className="h-4 w-4 text-neutral-400" />
            <h3 className="text-sm font-bold text-neutral-900 dark:text-white">Top Hotels by AI Usage</h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-neutral-100 dark:border-neutral-800 text-neutral-400 font-semibold">
                  <th className="pb-2">Hotel ID</th>
                  <th className="pb-2 text-right">Requests</th>
                  <th className="pb-2 text-right">Tokens</th>
                  <th className="pb-2 text-right">Cost</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800/50">
                {data.topHotels.map((h, i) => (
                  <tr key={i} className="hover:bg-neutral-50 dark:hover:bg-neutral-800/20">
                    <td className="py-2 font-mono text-neutral-900 dark:text-white">{h.hotelId.substring(0, 8)}...</td>
                    <td className="py-2 text-right font-mono">{h.requests.toLocaleString()}</td>
                    <td className="py-2 text-right font-mono">{h.tokens.toLocaleString()}</td>
                    <td className="py-2 text-right font-mono">${h.cost.toFixed(4)}</td>
                  </tr>
                ))}
                {data.topHotels.length === 0 && (
                  <tr><td colSpan={4} className="py-4 text-center text-neutral-400">No data</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl p-6 shadow-2xs">
          <div className="flex items-center gap-2 mb-4">
            <Bot className="h-4 w-4 text-neutral-400" />
            <h3 className="text-sm font-bold text-neutral-900 dark:text-white">Top Models</h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-neutral-100 dark:border-neutral-800 text-neutral-400 font-semibold">
                  <th className="pb-2">Model</th>
                  <th className="pb-2 text-right">Requests</th>
                  <th className="pb-2 text-right">Tokens</th>
                  <th className="pb-2 text-right">Latency</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800/50">
                {data.topModels.map((m, i) => (
                  <tr key={i} className="hover:bg-neutral-50 dark:hover:bg-neutral-800/20">
                    <td className="py-2 font-medium text-neutral-900 dark:text-white">{m.model}</td>
                    <td className="py-2 text-right font-mono">{m.requests.toLocaleString()}</td>
                    <td className="py-2 text-right font-mono">{m.tokens.toLocaleString()}</td>
                    <td className="py-2 text-right font-mono">{m.avgLatencyMs}ms</td>
                  </tr>
                ))}
                {data.topModels.length === 0 && (
                  <tr><td colSpan={4} className="py-4 text-center text-neutral-400">No data</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Budget Gauge */}
      <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl p-6 shadow-2xs">
        <div className="flex items-center gap-2 mb-4">
          <DollarSign className="h-4 w-4 text-neutral-400" />
          <h3 className="text-sm font-bold text-neutral-900 dark:text-white">AI Cost Budget Gauge</h3>
        </div>
        <div className="flex items-center gap-6">
          <div className="relative w-24 h-24">
            <svg className="w-24 h-24 -rotate-90" viewBox="0 0 36 36">
              <circle cx="18" cy="18" r="15.5" fill="none" stroke="currentColor" strokeWidth="3" className="text-neutral-200 dark:text-neutral-800" />
              <circle
                cx="18" cy="18" r="15.5" fill="none" stroke="currentColor" strokeWidth="3"
                strokeDasharray={`${Math.min(100, (data.costByProvider.reduce((s, p) => s + p.totalCost, 0) / 50) * 100)} 100`}
                strokeLinecap="round"
                className="text-violet-500"
              />
            </svg>
            <span className="absolute inset-0 flex items-center justify-center text-base font-extrabold text-neutral-900 dark:text-white">
              ${data.costByProvider.reduce((s, p) => s + p.totalCost, 0).toFixed(1)}
            </span>
          </div>
          <div className="text-xs text-neutral-400 space-y-1">
            <p>Total AI spend across all providers</p>
            <p>Budget threshold: <strong>$50.00</strong></p>
            <p>Usage: <strong>{Math.min(100, (data.costByProvider.reduce((s, p) => s + p.totalCost, 0) / 50) * 100).toFixed(1)}%</strong></p>
          </div>
        </div>
      </div>
    </div>
  );
}
