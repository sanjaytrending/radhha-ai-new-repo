'use client';

import React, { useState, useEffect } from 'react';
import {
  Building,
  Users,
  Bot,
  MessageSquare,
  Key,
  Cpu,
  Activity,
  Database,
  Wifi,
  ArrowUpRight,
  DollarSign,
  UserCheck,
  FolderLock,
  RefreshCw,
  Clock,
  LayoutGrid,
  TrendingUp,
  FileBarChart,
  HardDrive,
  Zap,
  AlertTriangle,
  BarChart3,
  Target,
} from 'lucide-react';

interface DailyPoint {
  date: string;
  count: number;
}

interface PlanBreakdown {
  name: string;
  count: number;
}

interface StorageInfo {
  documentsSize: number;
  documentCount: number;
  embeddingsSize: number;
  embeddingCount: number;
}

interface StatsPayload {
  platform: {
    totalHotels: number;
    activeHotels: number;
    trialHotels: number;
    suspendedHotels: number;
    expiredHotels: number;
    archivedHotels: number;
  };
  business: {
    mrr: number;
    arr: number;
    newHotels: number;
    churnRate: number;
    activeSubscriptions: number;
    monthlyGrowthRate: number;
    dailySignups: DailyPoint[];
    dailyChurn: DailyPoint[];
    revenueForecast: number;
    planBreakdown: PlanBreakdown[];
    avgBookingValue: number;
  };
  operations: {
    totalRooms: number;
    totalStaff: number;
    todayBookings: number;
    activeConversations: number;
    aiRequestsToday: number;
    whatsappMessagesToday: number;
  };
  usage: {
    totalAiRequests: number;
    totalAiTokens: number;
    totalWhatsAppMessages: number;
    storage: StorageInfo;
  };
  queue: {
    retryCount: number;
    deadLetterCount: number;
  };
  infrastructure: {
    database: { status: string; version: string; connections: number; size: string };
    redis: { status: string; host: string };
    websocket: { status: string; port: number };
    aiProviders: { status: string; providerList: string[] };
    queue: { status: string; pendingJobs: number };
    worker: { status: string; activeWorkers: number };
    system: { cpuUsage: number; memoryUsage: number; totalMemoryGB: number; freeMemoryGB: number };
    healthScore: number;
  };
}

function BarChart({ data, color = 'bg-neutral-900 dark:bg-white', height = 60 }: { data: { label: string; value: number }[]; color?: string; height?: number }) {
  const max = Math.max(...data.map(d => d.value), 1);
  return (
    <div className="flex items-end gap-1.5 h-full">
      {data.map((d, i) => (
        <div key={i} className="flex-1 flex flex-col items-center gap-1 group relative">
          <div className="w-full rounded-t" style={{ height: `${(d.value / max) * height}px`, backgroundColor: d.value > 0 ? undefined : 'transparent' }}>
            <div className={`w-full h-full rounded-t transition-all duration-300 ${color}`} style={{ opacity: 0.3 + (d.value / max) * 0.7 }} />
          </div>
          <span className="text-[8px] text-neutral-400 truncate w-full text-center">{d.label}</span>
          {d.value > 0 && (
            <span className="absolute -top-4 left-1/2 -translate-x-1/2 text-[9px] font-mono text-neutral-500 opacity-0 group-hover:opacity-100 transition-opacity bg-white dark:bg-neutral-900 px-1 rounded">
              {d.value}
            </span>
          )}
        </div>
      ))}
    </div>
  );
}

function Gauge({ value, max = 100, label, color = 'text-neutral-900 dark:text-white' }: { value: number; max?: number; label: string; color?: string }) {
  const pct = Math.min(100, (value / max) * 100);
  return (
    <div className="space-y-1">
      <div className="flex justify-between text-xs">
        <span className="text-neutral-400">{label}</span>
        <span className={`font-mono font-bold ${color}`}>{value.toLocaleString()}</span>
      </div>
      <div className="h-2 w-full bg-neutral-100 dark:bg-neutral-800 rounded-full overflow-hidden">
        <div className="h-full rounded-full transition-all duration-500 bg-neutral-900 dark:bg-white" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

export default function SuperAdminDashboard() {
  const [stats, setStats] = useState<StatsPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [lastRefreshed, setLastRefreshed] = useState<Date>(new Date());

  const fetchStats = async (isManual = false) => {
    if (isManual) setRefreshing(true);
    try {
      const res = await fetch('/api/super-admin/dashboard');
      if (!res.ok) throw new Error('Failed to fetch dashboard statistics');
      const data = await res.json();
      setStats(data);
      setLastRefreshed(new Date());
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    fetchStats();
    const interval = setInterval(() => fetchStats(), 30000);
    return () => clearInterval(interval);
  }, []);

  if (loading) {
    return (
      <div className="flex h-[60vh] items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <RefreshCw className="h-8 w-8 animate-spin text-neutral-400" />
          <p className="text-sm text-neutral-500">Retrieving system telemetry...</p>
        </div>
      </div>
    );
  }

  if (!stats) return null;

  const signupData = (stats.business.dailySignups || []).slice(-14).map((d: DailyPoint) => ({
    label: new Date(d.date).toLocaleDateString(undefined, { weekday: 'short' }),
    value: d.count,
  }));

  const churnData = (stats.business.dailyChurn || []).slice(-14).map((d: DailyPoint) => ({
    label: new Date(d.date).toLocaleDateString(undefined, { weekday: 'short' }),
    value: d.count,
  }));

  const usageItems = [
    { label: 'AI Requests', value: stats.usage?.totalAiRequests || 0, icon: Bot, desc: 'Total AI invocations' },
    { label: 'AI Tokens', value: stats.usage?.totalAiTokens || 0, icon: FileBarChart, desc: 'Total tokens consumed' },
    { label: 'WhatsApp Msgs', value: stats.usage?.totalWhatsAppMessages || 0, icon: MessageSquare, desc: 'Total WhatsApp dispatches' },
    { label: 'Documents', value: stats.usage?.storage?.documentCount || 0, icon: HardDrive, desc: 'Knowledge docs stored' },
  ];

  const planData = stats.business.planBreakdown || [];

  return (
    <div className="space-y-8 max-w-7xl mx-auto">
      {/* Header bar */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">Executive Dashboard</h2>
          <p className="text-sm text-neutral-500 dark:text-neutral-400">Live health, business intelligence, and operations telemetry.</p>
        </div>
        <div className="flex items-center gap-3">
          <span className="flex items-center gap-1.5 text-xs text-neutral-400 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 px-3 py-1.5 rounded-lg shadow-2xs font-medium">
            <Clock className="h-3.5 w-3.5" />
            Updated {lastRefreshed.toLocaleTimeString()}
          </span>
          <button
            onClick={() => fetchStats(true)}
            className="flex items-center gap-2 bg-neutral-950 dark:bg-white text-white dark:text-neutral-950 rounded-xl px-4 py-2 text-sm font-semibold hover:opacity-90 transition-all shadow-xs"
          >
            <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {/* 1. Platform KPIs Row */}
      <section className="space-y-4">
        <h3 className="text-sm font-bold uppercase tracking-wider text-neutral-400">Platform Tenant Health</h3>
        <div className="grid grid-cols-2 lg:grid-cols-6 gap-4">
          {[
            { label: 'Total Hotels', val: stats.platform.totalHotels, color: 'text-neutral-900 dark:text-white' },
            { label: 'Active Hotels', val: stats.platform.activeHotels, color: 'text-green-600 dark:text-green-400' },
            { label: 'Trial Hotels', val: stats.platform.trialHotels, color: 'text-blue-600 dark:text-blue-400' },
            { label: 'Suspended', val: stats.platform.suspendedHotels, color: 'text-rose-600 dark:text-rose-400' },
            { label: 'Expired', val: stats.platform.expiredHotels, color: 'text-amber-600 dark:text-amber-400' },
            { label: 'Archived', val: stats.platform.archivedHotels, color: 'text-neutral-400' },
          ].map((item, idx) => (
            <div key={idx} className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 shadow-2xs transition-all hover:scale-[1.01]">
              <p className="text-xs font-semibold text-neutral-400 truncate">{item.label}</p>
              <p className={`text-2xl font-bold tracking-tight mt-1.5 ${item.color}`}>{item.val}</p>
            </div>
          ))}
        </div>
      </section>

      {/* 2. Revenue & Growth */}
      <section className="grid md:grid-cols-2 lg:grid-cols-4 gap-6">
        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl p-6 shadow-2xs flex items-center justify-between">
          <div>
            <span className="text-xs font-bold uppercase tracking-wider text-neutral-400">Monthly Recurring (MRR)</span>
            <p className="text-3xl font-extrabold tracking-tight mt-2 text-neutral-900 dark:text-white">₹{stats.business.mrr.toLocaleString()}</p>
            <p className="text-xs text-neutral-500 mt-1 flex items-center gap-1"><ArrowUpRight className="h-3 w-3 text-green-500" /> Platform MRR</p>
          </div>
          <div className="bg-neutral-50 dark:bg-neutral-850 p-4 rounded-2xl">
            <DollarSign className="h-6 w-6 text-neutral-400" />
          </div>
        </div>

        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl p-6 shadow-2xs flex items-center justify-between">
          <div>
            <span className="text-xs font-bold uppercase tracking-wider text-neutral-400">Annual Recurring (ARR)</span>
            <p className="text-3xl font-extrabold tracking-tight mt-2 text-neutral-900 dark:text-white">₹{stats.business.arr.toLocaleString()}</p>
            <p className="text-xs text-neutral-500 mt-1">Projected MRR × 12</p>
          </div>
          <div className="bg-neutral-50 dark:bg-neutral-850 p-4 rounded-2xl">
            <Activity className="h-6 w-6 text-neutral-400" />
          </div>
        </div>

        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl p-6 shadow-2xs flex items-center justify-between">
          <div>
            <span className="text-xs font-bold uppercase tracking-wider text-neutral-400">Growth Rate (MoM)</span>
            <p className={`text-3xl font-extrabold tracking-tight mt-2 ${stats.business.monthlyGrowthRate >= 0 ? 'text-green-600 dark:text-green-400' : 'text-rose-600 dark:text-rose-400'}`}>
              {stats.business.monthlyGrowthRate >= 0 ? '+' : ''}{stats.business.monthlyGrowthRate}%
            </p>
            <p className="text-xs text-neutral-500 mt-1">Month over month</p>
          </div>
          <div className="bg-neutral-50 dark:bg-neutral-850 p-4 rounded-2xl">
            <TrendingUp className="h-6 w-6 text-neutral-400" />
          </div>
        </div>

        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl p-6 shadow-2xs flex items-center justify-between">
          <div>
            <span className="text-xs font-bold uppercase tracking-wider text-neutral-400">Churn Rate</span>
            <p className="text-3xl font-extrabold tracking-tight mt-2 text-rose-600 dark:text-rose-400">{stats.business.churnRate}%</p>
            <p className="text-xs text-neutral-500 mt-1">Last 30 days</p>
          </div>
          <div className="bg-neutral-50 dark:bg-neutral-850 p-4 rounded-2xl">
            <FolderLock className="h-6 w-6 text-neutral-400" />
          </div>
        </div>
      </section>

      {/* 3. Charts Row */}
      <div className="grid lg:grid-cols-2 gap-6">
        {/* Signup Trends */}
        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl p-6 shadow-2xs">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-sm font-bold text-neutral-900 dark:text-white">Daily Signups (14 days)</h3>
              <p className="text-[10px] text-neutral-400">New hotel registrations</p>
            </div>
            <div className="bg-green-50 dark:bg-green-950/40 p-2 rounded-lg">
              <TrendingUp className="h-4 w-4 text-green-600 dark:text-green-400" />
            </div>
          </div>
          <div className="h-24">
            <BarChart data={signupData.length > 0 ? signupData : [{ label: 'No data', value: 0 }]} color="bg-green-500" />
          </div>
        </div>

        {/* Churn Trends */}
        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl p-6 shadow-2xs">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-sm font-bold text-neutral-900 dark:text-white">Daily Churn (14 days)</h3>
              <p className="text-[10px] text-neutral-400">Hotels expired/suspended</p>
            </div>
            <div className="bg-rose-50 dark:bg-rose-950/40 p-2 rounded-lg">
              <AlertTriangle className="h-4 w-4 text-rose-600 dark:text-rose-400" />
            </div>
          </div>
          <div className="h-24">
            <BarChart data={churnData.length > 0 ? churnData : [{ label: 'No data', value: 0 }]} color="bg-rose-500" />
          </div>
        </div>
      </div>

      {/* 4. Infrastructure Health Row */}
      <section className="grid lg:grid-cols-4 gap-6">
        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl p-6 shadow-2xs col-span-1">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-bold text-neutral-900 dark:text-white">Platform Health</h3>
            <Target className="h-4 w-4 text-neutral-400" />
          </div>
          <div className="flex flex-col items-center gap-2">
            <div className="relative w-24 h-24">
              <svg className="w-24 h-24 -rotate-90" viewBox="0 0 36 36">
                <circle cx="18" cy="18" r="15.5" fill="none" stroke="currentColor" strokeWidth="3" className="text-neutral-200 dark:text-neutral-800" />
                <circle
                  cx="18" cy="18" r="15.5" fill="none" stroke="currentColor" strokeWidth="3"
                  strokeDasharray={`${stats.infrastructure.healthScore} ${100 - stats.infrastructure.healthScore}`}
                  strokeLinecap="round"
                  className={stats.infrastructure.healthScore >= 80 ? 'text-green-500' : stats.infrastructure.healthScore >= 50 ? 'text-amber-500' : 'text-rose-500'}
                />
              </svg>
              <span className="absolute inset-0 flex items-center justify-center text-lg font-extrabold">{stats.infrastructure.healthScore}%</span>
            </div>
            <p className="text-[10px] text-neutral-400 text-center">Composite: DB, Redis, Queue, System</p>
          </div>
        </div>

        <div className="lg:col-span-3 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl p-6 shadow-2xs space-y-4">
          <div className="flex items-center gap-4">
            <div className="bg-green-50 dark:bg-green-950/40 p-2.5 rounded-xl text-green-600 dark:text-green-400">
              <Database className="h-5 w-5" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-neutral-900 dark:text-white">PostgreSQL</span>
                <span className="text-[9px] bg-green-100 dark:bg-green-950 text-green-700 dark:text-green-400 px-2 py-0.5 rounded font-mono font-bold">{stats.infrastructure.database.status}</span>
              </div>
              <p className="text-[10px] text-neutral-400 mt-0.5 truncate">{stats.infrastructure.database.version}</p>
              <div className="flex gap-4 mt-1 text-[10px] text-neutral-500 font-mono">
                <span>Conns: <strong>{stats.infrastructure.database.connections}</strong></span>
                <span>Size: <strong>{stats.infrastructure.database.size}</strong></span>
              </div>
            </div>
          </div>
          <div className="grid grid-cols-3 gap-4 pt-2 border-t border-neutral-100 dark:border-neutral-800/80">
            <div className="flex items-center gap-2">
              <Activity className="h-3.5 w-3.5 text-red-400" />
              <div>
                <p className="text-[10px] text-neutral-400">Redis</p>
                <span className="text-[10px] font-bold text-green-600 dark:text-green-400">{stats.infrastructure.redis.status}</span>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Wifi className="h-3.5 w-3.5 text-blue-400" />
              <div>
                <p className="text-[10px] text-neutral-400">WebSocket</p>
                <span className="text-[10px] font-bold text-green-600 dark:text-green-400">{stats.infrastructure.websocket.status}</span>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Zap className="h-3.5 w-3.5 text-neutral-400" />
              <div>
                <p className="text-[10px] text-neutral-400">Workers</p>
                <span className="text-[10px] font-bold text-green-600 dark:text-green-400">{stats.infrastructure.worker.activeWorkers} active</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 5. CPU / Memory + Queue Health */}
      <div className="grid lg:grid-cols-2 gap-6">
        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl p-6 shadow-2xs space-y-4">
          <h3 className="text-sm font-bold text-neutral-900 dark:text-white flex items-center gap-2">
            <Cpu className="h-4 w-4 text-neutral-400" /> System Resources
          </h3>
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11px] font-semibold text-neutral-500">
              <span className="flex items-center gap-1.5"><Cpu className="h-3.5 w-3.5" /> CPU Utilization</span>
              <span className="font-mono">{stats.infrastructure.system.cpuUsage}%</span>
            </div>
            <div className="h-2 w-full bg-neutral-100 dark:bg-neutral-800 rounded-full overflow-hidden">
              <div className="h-full bg-neutral-900 dark:bg-white rounded-full transition-all duration-500" style={{ width: `${stats.infrastructure.system.cpuUsage}%` }} />
            </div>
          </div>
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11px] font-semibold text-neutral-500">
              <span className="flex items-center gap-1.5"><Activity className="h-3.5 w-3.5" /> Memory (RAM)</span>
              <span className="font-mono">{stats.infrastructure.system.memoryUsage}%</span>
            </div>
            <div className="h-2 w-full bg-neutral-100 dark:bg-neutral-800 rounded-full overflow-hidden">
              <div className="h-full bg-neutral-900 dark:bg-white rounded-full transition-all duration-500" style={{ width: `${stats.infrastructure.system.memoryUsage}%` }} />
            </div>
            <p className="text-[9px] text-neutral-400 font-mono mt-1 text-right">
              Used: {Math.round((stats.infrastructure.system.totalMemoryGB * stats.infrastructure.system.memoryUsage) / 100)}GB / {stats.infrastructure.system.totalMemoryGB}GB
            </p>
          </div>
        </div>

        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl p-6 shadow-2xs space-y-4">
          <h3 className="text-sm font-bold text-neutral-900 dark:text-white flex items-center gap-2">
            <BarChart3 className="h-4 w-4 text-neutral-400" /> Queue Health
          </h3>
          <div className="grid grid-cols-2 gap-4">
            <div className="bg-neutral-50 dark:bg-neutral-800/40 rounded-xl p-4">
              <p className="text-[10px] text-neutral-400 font-semibold">Retry Queue</p>
              <p className={`text-xl font-extrabold mt-1 ${stats.queue.retryCount > 20 ? 'text-amber-600' : 'text-neutral-900 dark:text-white'}`}>
                {stats.queue.retryCount}
              </p>
              <p className="text-[9px] text-neutral-400 mt-0.5">Jobs retrying</p>
            </div>
            <div className="bg-neutral-50 dark:bg-neutral-800/40 rounded-xl p-4">
              <p className="text-[10px] text-neutral-400 font-semibold">Dead Letters</p>
              <p className={`text-xl font-extrabold mt-1 ${stats.queue.deadLetterCount > 10 ? 'text-rose-600' : 'text-neutral-900 dark:text-white'}`}>
                {stats.queue.deadLetterCount}
              </p>
              <p className="text-[9px] text-neutral-400 mt-0.5">Failed permanently</p>
            </div>
          </div>
          <Gauge
            value={stats.queue.retryCount + stats.queue.deadLetterCount}
            max={50}
            label="Queue Pressure"
            color={(stats.queue.retryCount + stats.queue.deadLetterCount) > 20 ? 'text-amber-600' : 'text-green-600'}
          />
        </div>
      </div>

      {/* 6. Revenue Forecast + Avg Booking Value */}
      <div className="grid lg:grid-cols-3 gap-6">
        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl p-6 shadow-2xs">
          <h3 className="text-sm font-bold text-neutral-900 dark:text-white flex items-center gap-2 mb-4">
            <DollarSign className="h-4 w-4 text-neutral-400" /> Revenue Forecast
          </h3>
          <div className="flex items-center gap-4">
            <div className="relative w-20 h-20">
              <svg className="w-20 h-20 -rotate-90" viewBox="0 0 36 36">
                <circle cx="18" cy="18" r="15.5" fill="none" stroke="currentColor" strokeWidth="3" className="text-neutral-200 dark:text-neutral-800" />
                <circle
                  cx="18" cy="18" r="15.5" fill="none" stroke="currentColor" strokeWidth="3"
                  strokeDasharray={`${Math.min(100, (stats.business.revenueForecast / (stats.business.mrr * 1.5 || 1)) * 100)} 100`}
                  strokeLinecap="round"
                  className="text-emerald-500"
                />
              </svg>
              <span className="absolute inset-0 flex items-center justify-center text-lg font-extrabold text-emerald-600">₹{(stats.business.revenueForecast / 1000).toFixed(0)}K</span>
            </div>
            <div>
              <p className="text-xs text-neutral-500">Next month projection</p>
              <p className="text-xl font-extrabold text-neutral-900 dark:text-white">₹{stats.business.revenueForecast.toLocaleString()}</p>
              <p className="text-[10px] text-neutral-400 mt-1">Based on last 3 months avg × 1.1</p>
            </div>
          </div>
        </div>

        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl p-6 shadow-2xs">
          <h3 className="text-sm font-bold text-neutral-900 dark:text-white flex items-center gap-2 mb-4">
            <UserCheck className="h-4 w-4 text-neutral-400" /> Avg Booking Value
          </h3>
          <p className="text-3xl font-extrabold text-neutral-900 dark:text-white">₹{stats.business.avgBookingValue.toLocaleString()}</p>
          <p className="text-xs text-neutral-400 mt-1">Last 90 days confirmed bookings</p>
        </div>

        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl p-6 shadow-2xs">
          <h3 className="text-sm font-bold text-neutral-900 dark:text-white flex items-center gap-2 mb-4">
            <Building className="h-4 w-4 text-neutral-400" /> Active Hotels by Plan
          </h3>
          <div className="space-y-2">
            {planData.length > 0 ? planData.slice(0, 5).map((p, i) => (
              <div key={i} className="flex items-center justify-between">
                <span className="text-xs font-medium capitalize text-neutral-700 dark:text-neutral-300">{p.name}</span>
                <span className="text-xs font-mono font-bold text-neutral-900 dark:text-white">{p.count}</span>
              </div>
            )) : (
              <p className="text-xs text-neutral-400">No plan data</p>
            )}
          </div>
        </div>
      </div>

      {/* 7. Usage Breakdown */}
      <section className="space-y-4">
        <h3 className="text-sm font-bold uppercase tracking-wider text-neutral-400">Platform Usage Breakdown</h3>
        <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-4">
          {usageItems.map((item, idx) => {
            const Icon = item.icon;
            return (
              <div key={idx} className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 shadow-2xs flex items-start gap-4">
                <div className="bg-neutral-50 dark:bg-neutral-850 p-3 rounded-xl text-neutral-500 dark:text-neutral-400">
                  <Icon className="h-5 w-5" />
                </div>
                <div>
                  <span className="text-xs font-semibold text-neutral-400 block">{item.label}</span>
                  <p className="text-xl font-bold mt-1 text-neutral-900 dark:text-white">{item.value.toLocaleString()}</p>
                  <p className="text-[10px] text-neutral-400 mt-0.5">{item.desc}</p>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* 8. Operations & Infrastructure */}
      <div className="grid lg:grid-cols-3 gap-8">
        <div className="lg:col-span-2 space-y-6">
          <h3 className="text-sm font-bold uppercase tracking-wider text-neutral-400">Real-Time Operations</h3>
          <div className="grid md:grid-cols-2 gap-4">
            {[
              { label: 'Total Rooms Managed', val: stats.operations.totalRooms, desc: 'Across active properties', icon: LayoutGrid },
              { label: 'Active Hotel Staff', val: stats.operations.totalStaff, desc: 'Registered user profiles', icon: Users },
              { label: "Today's Guest Bookings", val: stats.operations.todayBookings, desc: 'Booked reservations today', icon: UserCheck },
              { label: 'Active AI Conversations', val: stats.operations.activeConversations, desc: 'Ongoing chatbot sessions', icon: MessageSquare },
              { label: 'AI Token Invocations', val: stats.operations.aiRequestsToday, desc: 'Token request metrics today', icon: Bot },
              { label: 'WhatsApp Dispatches', val: stats.operations.whatsappMessagesToday, desc: 'Delivered WhatsApp bills/texts', icon: Key },
            ].map((op, idx) => {
              const Icon = op.icon;
              return (
                <div key={idx} className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 shadow-2xs flex items-start gap-4">
                  <div className="bg-neutral-50 dark:bg-neutral-850 p-3 rounded-xl text-neutral-500 dark:text-neutral-400">
                    <Icon className="h-5 w-5" />
                  </div>
                  <div>
                    <span className="text-xs font-semibold text-neutral-400 block">{op.label}</span>
                    <p className="text-xl font-bold mt-1 text-neutral-900 dark:text-white">{op.val.toLocaleString()}</p>
                    <p className="text-[10px] text-neutral-400 mt-0.5">{op.desc}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="space-y-6">
          <h3 className="text-sm font-bold uppercase tracking-wider text-neutral-400">System Infrastructure Health</h3>
          <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl p-6 shadow-2xs space-y-6">
            <div className="flex items-start gap-4">
              <div className="bg-green-50 dark:bg-green-950/40 p-2.5 rounded-xl text-green-600 dark:text-green-400">
                <Database className="h-5 w-5" />
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-neutral-900 dark:text-white">PostgreSQL Database</span>
                  <span className="text-[9px] bg-green-100 dark:bg-green-950 text-green-700 dark:text-green-400 px-2 py-0.5 rounded font-mono font-bold">{stats.infrastructure.database.status}</span>
                </div>
                <p className="text-[10px] text-neutral-400 mt-1 truncate">{stats.infrastructure.database.version}</p>
                <div className="flex gap-4 mt-2 text-[10px] text-neutral-500 font-mono">
                  <span>Conns: <strong>{stats.infrastructure.database.connections}</strong></span>
                  <span>Disk Size: <strong>{stats.infrastructure.database.size}</strong></span>
                </div>
              </div>
            </div>

            <div className="flex items-start gap-4 border-t border-neutral-100 dark:border-neutral-800/80 pt-4">
              <div className="bg-red-50 dark:bg-red-950/40 p-2.5 rounded-xl text-red-650 dark:text-red-400">
                <Activity className="h-5 w-5" />
              </div>
              <div className="flex-1">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-neutral-900 dark:text-white">Redis Cache & Sessions</span>
                  <span className="text-[9px] bg-green-100 dark:bg-green-950 text-green-700 dark:text-green-400 px-2 py-0.5 rounded font-mono font-bold">{stats.infrastructure.redis.status}</span>
                </div>
                <p className="text-[10px] text-neutral-400 mt-1 truncate">{stats.infrastructure.redis.host}</p>
              </div>
            </div>

            <div className="flex items-start gap-4 border-t border-neutral-100 dark:border-neutral-800/80 pt-4">
              <div className="bg-blue-50 dark:bg-blue-950/40 p-2.5 rounded-xl text-blue-650 dark:text-blue-400">
                <Wifi className="h-5 w-5" />
              </div>
              <div className="flex-1">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-neutral-900 dark:text-white">WebSocket Gateway</span>
                  <span className="text-[9px] bg-green-100 dark:bg-green-950 text-green-700 dark:text-green-400 px-2 py-0.5 rounded font-mono font-bold">{stats.infrastructure.websocket.status}</span>
                </div>
                <p className="text-[10px] text-neutral-400 mt-1">Socket server port {stats.infrastructure.websocket.port}</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
