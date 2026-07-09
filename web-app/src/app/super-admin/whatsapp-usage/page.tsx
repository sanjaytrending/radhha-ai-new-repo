'use client';

import React, { useState, useEffect } from 'react';
import {
  MessageSquare,
  RefreshCw,
  Clock,
  DollarSign,
  AlertTriangle,
  TrendingUp,
  BarChart3,
  Send,
  Eye,
  Reply,
  Image,
  FileText,
  Users,
} from 'lucide-react';

interface DailyPoint {
  date: string;
  messages: number;
  cost: number;
}

interface TopHotel {
  hotelId: string;
  messages: number;
  cost: number;
  failures: number;
}

interface WAData {
  totals: {
    totalMessages: number;
    templateMessages: number;
    mediaMessages: number;
    totalConversations: number;
    totalCost: number;
    failures: number;
    readRate: number;
    replyRate: number;
  };
  topHotels: TopHotel[];
  daily: DailyPoint[];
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

export default function WhatsAppUsageDashboard() {
  const [data, setData] = useState<WAData | null>(null);
  const [loading, setLoading] = useState(true);
  const [lastRefreshed, setLastRefreshed] = useState<Date>(new Date());

  const fetchData = async () => {
    try {
      const res = await fetch('/api/super-admin/whatsapp-usage');
      if (!res.ok) throw new Error('Failed to fetch WhatsApp usage');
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
          <p className="text-sm text-neutral-500">Loading WhatsApp telemetry...</p>
        </div>
      </div>
    );
  }

  if (!data) return null;

  const dailyLabels = data.daily.slice(-14).map(d => ({
    label: new Date(d.date).toLocaleDateString(undefined, { weekday: 'short' }),
    value: d.messages,
  }));

  return (
    <div className="space-y-8 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">WhatsApp Usage Dashboard</h2>
          <p className="text-sm text-neutral-500 dark:text-neutral-400">Platform-wide WhatsApp messaging metrics, costs, and engagement.</p>
        </div>
        <span className="flex items-center gap-1.5 text-xs text-neutral-400 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 px-3 py-1.5 rounded-lg shadow-2xs font-medium">
          <Clock className="h-3.5 w-3.5" />
          Updated {lastRefreshed.toLocaleTimeString()}
        </span>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 shadow-2xs">
          <p className="text-xs font-semibold text-neutral-400">Total Messages</p>
          <p className="text-2xl font-bold mt-1 text-neutral-900 dark:text-white">{data.totals.totalMessages.toLocaleString()}</p>
          <p className="text-[10px] text-neutral-400 mt-0.5">All-time platform</p>
        </div>
        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 shadow-2xs">
          <p className="text-xs font-semibold text-neutral-400">Total Conversations</p>
          <p className="text-2xl font-bold mt-1 text-neutral-900 dark:text-white">{data.totals.totalConversations.toLocaleString()}</p>
          <p className="text-[10px] text-neutral-400 mt-0.5">Unique threads</p>
        </div>
        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 shadow-2xs">
          <p className="text-xs font-semibold text-neutral-400">Total Cost</p>
          <p className="text-2xl font-bold mt-1 text-neutral-900 dark:text-white">${data.totals.totalCost.toFixed(2)}</p>
          <p className="text-[10px] text-neutral-400 mt-0.5">Platform spend</p>
        </div>
        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 shadow-2xs">
          <p className="text-xs font-semibold text-neutral-400">Failures</p>
          <p className={`text-2xl font-bold mt-1 ${data.totals.failures > 50 ? 'text-rose-600' : 'text-neutral-900 dark:text-white'}`}>{data.totals.failures.toLocaleString()}</p>
          <p className="text-[10px] text-neutral-400 mt-0.5">Failed dispatches</p>
        </div>
      </div>

      {/* Message Breakdown + Engagement */}
      <div className="grid lg:grid-cols-2 gap-6">
        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl p-6 shadow-2xs">
          <div className="flex items-center gap-2 mb-4">
            <FileText className="h-4 w-4 text-neutral-400" />
            <h3 className="text-sm font-bold text-neutral-900 dark:text-white">Message Breakdown</h3>
          </div>
          <div className="grid grid-cols-3 gap-4">
            <div className="bg-neutral-50 dark:bg-neutral-800/40 rounded-xl p-4 text-center">
              <Send className="h-5 w-5 mx-auto mb-1 text-neutral-400" />
              <p className="text-lg font-extrabold text-neutral-900 dark:text-white">{data.totals.totalMessages.toLocaleString()}</p>
              <p className="text-[10px] text-neutral-400">Total</p>
            </div>
            <div className="bg-neutral-50 dark:bg-neutral-800/40 rounded-xl p-4 text-center">
              <FileText className="h-5 w-5 mx-auto mb-1 text-blue-400" />
              <p className="text-lg font-extrabold text-blue-600">{data.totals.templateMessages.toLocaleString()}</p>
              <p className="text-[10px] text-neutral-400">Templates</p>
            </div>
            <div className="bg-neutral-50 dark:bg-neutral-800/40 rounded-xl p-4 text-center">
              <Image className="h-5 w-5 mx-auto mb-1 text-amber-400" />
              <p className="text-lg font-extrabold text-amber-600">{data.totals.mediaMessages.toLocaleString()}</p>
              <p className="text-[10px] text-neutral-400">Media</p>
            </div>
          </div>
        </div>

        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl p-6 shadow-2xs">
          <div className="flex items-center gap-2 mb-4">
            <Eye className="h-4 w-4 text-neutral-400" />
            <h3 className="text-sm font-bold text-neutral-900 dark:text-white">Engagement Rates</h3>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="bg-neutral-50 dark:bg-neutral-800/40 rounded-xl p-4">
              <div className="flex items-center gap-2 mb-2">
                <Eye className="h-4 w-4 text-green-500" />
                <span className="text-xs font-semibold text-neutral-500">Read Rate</span>
              </div>
              <p className="text-3xl font-extrabold text-green-600">{data.totals.readRate}%</p>
              <p className="text-[10px] text-neutral-400 mt-1">Messages read</p>
            </div>
            <div className="bg-neutral-50 dark:bg-neutral-800/40 rounded-xl p-4">
              <div className="flex items-center gap-2 mb-2">
                <Reply className="h-4 w-4 text-blue-500" />
                <span className="text-xs font-semibold text-neutral-500">Reply Rate</span>
              </div>
              <p className="text-3xl font-extrabold text-blue-600">{data.totals.replyRate}%</p>
              <p className="text-[10px] text-neutral-400 mt-1">Messages replied</p>
            </div>
          </div>
        </div>
      </div>

      {/* Daily Trend */}
      <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl p-6 shadow-2xs">
        <div className="flex items-center gap-2 mb-4">
          <TrendingUp className="h-4 w-4 text-neutral-400" />
          <h3 className="text-sm font-bold text-neutral-900 dark:text-white">Daily Message Volume (14 days)</h3>
        </div>
        <div className="h-28">
          <BarChartCSS data={dailyLabels} color="bg-emerald-500" height={100} />
        </div>
      </div>

      {/* Top Hotels */}
      <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl p-6 shadow-2xs">
        <div className="flex items-center gap-2 mb-4">
          <Users className="h-4 w-4 text-neutral-400" />
          <h3 className="text-sm font-bold text-neutral-900 dark:text-white">Top Hotels by WhatsApp Usage</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-neutral-100 dark:border-neutral-800 text-neutral-400 font-semibold">
                <th className="pb-2">Hotel ID</th>
                <th className="pb-2 text-right">Messages</th>
                <th className="pb-2 text-right">Cost</th>
                <th className="pb-2 text-right">Failures</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800/50">
              {data.topHotels.map((h, i) => (
                <tr key={i} className="hover:bg-neutral-50 dark:hover:bg-neutral-800/20">
                  <td className="py-2 font-mono text-neutral-900 dark:text-white">{h.hotelId.substring(0, 8)}...</td>
                  <td className="py-2 text-right font-mono">{h.messages.toLocaleString()}</td>
                  <td className="py-2 text-right font-mono">${h.cost.toFixed(2)}</td>
                  <td className="py-2 text-right font-mono">{h.failures}</td>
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
  );
}
