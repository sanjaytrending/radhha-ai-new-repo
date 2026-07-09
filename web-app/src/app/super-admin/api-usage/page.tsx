'use client';

import React, { useState, useEffect } from 'react';
import {
  Activity,
  RefreshCw,
  Clock,
  AlertTriangle,
  TrendingUp,
  BarChart3,
  Zap,
  Server,
  Users,
  Route,
  Ban,
} from 'lucide-react';

interface EndpointStat {
  endpoint: string;
  requests: number;
  avgLatencyMs: number;
  errors: number;
}

interface HotelStat {
  hotelId: string;
  requests: number;
  errors: number;
  avgLatencyMs: number;
}

interface DailyUsage {
  date: string;
  requests: number;
  errors: number;
  avgLatencyMs: number;
}

interface APIData {
  totals: {
    totalRequests: number;
    avgLatencyMs: number;
    errorCount: number;
    serverErrorCount: number;
    rateLimitEvents: number;
  };
  topEndpoints: EndpointStat[];
  topHotels: HotelStat[];
  dailyUsage: DailyUsage[];
}

function BarChartCSS({ data, color = 'bg-neutral-900 dark:bg-white', height = 60 }: { data: { label: string; value: number }[]; color?: string; height?: number }) {
  const max = Math.max(...data.map(d => d.value), 1);
  return (
    <div className="flex items-end gap-1.5" style={{ height }}>
      {data.slice(0, 14).map((d, i) => (
        <div key={i} className="flex-1 flex flex-col items-center gap-1">
          <div className="w-full rounded-t transition-all duration-300" style={{ height: `${(d.value / max) * (height - 16)}px` }}>
            <div className={`w-full h-full rounded-t ${color}`} style={{ opacity: 0.3 + (d.value / max) * 0.7 }} />
          </div>
          <span className="text-[7px] text-neutral-400 truncate w-full text-center">{d.label}</span>
        </div>
      ))}
    </div>
  );
}

export default function APIUsageDashboard() {
  const [data, setData] = useState<APIData | null>(null);
  const [loading, setLoading] = useState(true);
  const [lastRefreshed, setLastRefreshed] = useState<Date>(new Date());

  const fetchData = async () => {
    try {
      const res = await fetch('/api/super-admin/api-usage');
      if (!res.ok) throw new Error('Failed to fetch API usage');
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
          <p className="text-sm text-neutral-500">Loading API telemetry...</p>
        </div>
      </div>
    );
  }

  if (!data) return null;

  const dailyLabels = data.dailyUsage.slice(-14).map(d => ({
    label: new Date(d.date).toLocaleDateString(undefined, { weekday: 'short' }),
    value: d.requests,
  }));

  const errorRate = data.totals.totalRequests > 0
    ? ((data.totals.errorCount / data.totals.totalRequests) * 100).toFixed(2)
    : '0.00';

  return (
    <div className="space-y-8 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">API Usage Dashboard</h2>
          <p className="text-sm text-neutral-500 dark:text-neutral-400">Platform-wide API request metrics, latency, and error tracking.</p>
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
          <p className="text-xs font-semibold text-neutral-400">Avg Latency</p>
          <p className="text-2xl font-bold mt-1 text-neutral-900 dark:text-white">{data.totals.avgLatencyMs}ms</p>
          <p className="text-[10px] text-neutral-400 mt-0.5">Average response time</p>
        </div>
        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 shadow-2xs">
          <p className="text-xs font-semibold text-neutral-400">Error Rate</p>
          <p className={`text-2xl font-bold mt-1 ${parseFloat(errorRate) > 5 ? 'text-rose-600' : 'text-neutral-900 dark:text-white'}`}>{errorRate}%</p>
          <p className="text-[10px] text-neutral-400 mt-0.5">4xx + 5xx errors</p>
        </div>
        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 shadow-2xs">
          <p className="text-xs font-semibold text-neutral-400">Rate Limited</p>
          <p className="text-2xl font-bold mt-1 text-amber-600">{data.totals.rateLimitEvents.toLocaleString()}</p>
          <p className="text-[10px] text-neutral-400 mt-0.5">429 events</p>
        </div>
      </div>

      {/* Latency + Error Detail */}
      <div className="grid lg:grid-cols-2 gap-6">
        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl p-6 shadow-2xs">
          <div className="flex items-center gap-2 mb-4">
            <Zap className="h-4 w-4 text-neutral-400" />
            <h3 className="text-sm font-bold text-neutral-900 dark:text-white">Latency Distribution</h3>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="bg-neutral-50 dark:bg-neutral-800/40 rounded-xl p-4 text-center">
              <p className="text-[10px] text-neutral-400 font-semibold">Average</p>
              <p className="text-2xl font-extrabold text-neutral-900 dark:text-white">{data.totals.avgLatencyMs}ms</p>
            </div>
            <div className="bg-neutral-50 dark:bg-neutral-800/40 rounded-xl p-4 text-center">
              <p className="text-[10px] text-neutral-400 font-semibold">Server Errors (5xx)</p>
              <p className="text-2xl font-extrabold text-rose-600">{data.totals.serverErrorCount.toLocaleString()}</p>
            </div>
          </div>
        </div>

        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl p-6 shadow-2xs">
          <div className="flex items-center gap-2 mb-4">
            <AlertTriangle className="h-4 w-4 text-neutral-400" />
            <h3 className="text-sm font-bold text-neutral-900 dark:text-white">Error Overview</h3>
          </div>
          <div className="grid grid-cols-3 gap-4">
            <div className="bg-neutral-50 dark:bg-neutral-800/40 rounded-xl p-3 text-center">
              <Ban className="h-5 w-5 mx-auto mb-1 text-amber-500" />
              <p className="text-lg font-extrabold text-amber-600">{data.totals.rateLimitEvents}</p>
              <p className="text-[9px] text-neutral-400">Rate Limited</p>
            </div>
            <div className="bg-neutral-50 dark:bg-neutral-800/40 rounded-xl p-3 text-center">
              <AlertTriangle className="h-5 w-5 mx-auto mb-1 text-rose-500" />
              <p className="text-lg font-extrabold text-rose-600">{data.totals.errorCount.toLocaleString()}</p>
              <p className="text-[9px] text-neutral-400">Total Errors</p>
            </div>
            <div className="bg-neutral-50 dark:bg-neutral-800/40 rounded-xl p-3 text-center">
              <Server className="h-5 w-5 mx-auto mb-1 text-red-500" />
              <p className="text-lg font-extrabold text-red-600">{data.totals.serverErrorCount.toLocaleString()}</p>
              <p className="text-[9px] text-neutral-400">5xx Errors</p>
            </div>
          </div>
        </div>
      </div>

      {/* Daily Request Volume */}
      <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl p-6 shadow-2xs">
        <div className="flex items-center gap-2 mb-4">
          <TrendingUp className="h-4 w-4 text-neutral-400" />
          <h3 className="text-sm font-bold text-neutral-900 dark:text-white">Daily Request Volume (14 days)</h3>
        </div>
        <div className="h-28">
          <BarChartCSS data={dailyLabels} color="bg-indigo-500" height={100} />
        </div>
      </div>

      {/* Top Endpoints */}
      <div className="grid lg:grid-cols-2 gap-6">
        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl p-6 shadow-2xs">
          <div className="flex items-center gap-2 mb-4">
            <Route className="h-4 w-4 text-neutral-400" />
            <h3 className="text-sm font-bold text-neutral-900 dark:text-white">Top Endpoints</h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-neutral-100 dark:border-neutral-800 text-neutral-400 font-semibold">
                  <th className="pb-2">Endpoint</th>
                  <th className="pb-2 text-right">Requests</th>
                  <th className="pb-2 text-right">Latency</th>
                  <th className="pb-2 text-right">Errors</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800/50">
                {data.topEndpoints.map((e, i) => (
                  <tr key={i} className="hover:bg-neutral-50 dark:hover:bg-neutral-800/20">
                    <td className="py-2 font-mono text-[10px] text-neutral-900 dark:text-white truncate max-w-[160px]">{e.endpoint}</td>
                    <td className="py-2 text-right font-mono">{e.requests.toLocaleString()}</td>
                    <td className="py-2 text-right font-mono">{e.avgLatencyMs}ms</td>
                    <td className="py-2 text-right font-mono">{e.errors}</td>
                  </tr>
                ))}
                {data.topEndpoints.length === 0 && (
                  <tr><td colSpan={4} className="py-4 text-center text-neutral-400">No data</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl p-6 shadow-2xs">
          <div className="flex items-center gap-2 mb-4">
            <Users className="h-4 w-4 text-neutral-400" />
            <h3 className="text-sm font-bold text-neutral-900 dark:text-white">Top Hotels by API Usage</h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-neutral-100 dark:border-neutral-800 text-neutral-400 font-semibold">
                  <th className="pb-2">Hotel ID</th>
                  <th className="pb-2 text-right">Requests</th>
                  <th className="pb-2 text-right">Errors</th>
                  <th className="pb-2 text-right">Latency</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800/50">
                {data.topHotels.map((h, i) => (
                  <tr key={i} className="hover:bg-neutral-50 dark:hover:bg-neutral-800/20">
                    <td className="py-2 font-mono text-neutral-900 dark:text-white">{h.hotelId.substring(0, 8)}...</td>
                    <td className="py-2 text-right font-mono">{h.requests.toLocaleString()}</td>
                    <td className="py-2 text-right font-mono">{h.errors}</td>
                    <td className="py-2 text-right font-mono">{h.avgLatencyMs}ms</td>
                  </tr>
                ))}
                {data.topHotels.length === 0 && (
                  <tr><td colSpan={4} className="py-4 text-center text-neutral-400">No data</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
