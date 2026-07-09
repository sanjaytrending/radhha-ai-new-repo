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
  LayoutGrid
} from 'lucide-react';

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
  };
  operations: {
    totalRooms: number;
    totalStaff: number;
    todayBookings: number;
    activeConversations: number;
    aiRequestsToday: number;
    whatsappMessagesToday: number;
  };
  infrastructure: {
    database: {
      status: string;
      version: string;
      connections: number;
      size: string;
    };
    redis: {
      status: string;
      host: string;
    };
    websocket: {
      status: string;
      port: number;
    };
    aiProviders: {
      status: string;
      providerList: string[];
    };
    queue: {
      status: string;
      pendingJobs: number;
    };
    system: {
      cpuUsage: number;
      memoryUsage: number;
      totalMemoryGB: number;
      freeMemoryGB: number;
    };
  };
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
    // Auto-refresh every 30 seconds
    const interval = setInterval(() => {
      fetchStats();
    }, 30000);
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
            { label: 'Suspended', val: stats.platform.suspendedHotels, color: 'text-rose-600 dark:text-rose-455' },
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

      {/* 2. Business & Financial Performance Row */}
      <section className="grid md:grid-cols-2 lg:grid-cols-4 gap-6">
        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl p-6 shadow-2xs flex items-center justify-between">
          <div>
            <span className="text-xs font-bold uppercase tracking-wider text-neutral-400">Monthly Recurring (MRR)</span>
            <p className="text-3xl font-extrabold tracking-tight mt-2 text-neutral-900 dark:text-white">₹{stats.business.mrr.toLocaleString()}</p>
            <p className="text-xs text-neutral-500 mt-1 flex items-center gap-1"><ArrowUpRight className="h-3 w-3 text-green-500" /> ₹2,000 / Starter min</p>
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
            <span className="text-xs font-bold uppercase tracking-wider text-neutral-400">New Hotels (30d)</span>
            <p className="text-3xl font-extrabold tracking-tight mt-2 text-neutral-900 dark:text-white">+{stats.business.newHotels}</p>
            <p className="text-xs text-neutral-500 mt-1">Growth registrations</p>
          </div>
          <div className="bg-neutral-50 dark:bg-neutral-850 p-4 rounded-2xl">
            <Building className="h-6 w-6 text-neutral-400" />
          </div>
        </div>

        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl p-6 shadow-2xs flex items-center justify-between">
          <div>
            <span className="text-xs font-bold uppercase tracking-wider text-neutral-400">Churn Rate</span>
            <p className="text-3xl font-extrabold tracking-tight mt-2 text-rose-600 dark:text-rose-400">{stats.business.churnRate}%</p>
            <p className="text-xs text-neutral-500 mt-1">Stable platform target</p>
          </div>
          <div className="bg-neutral-50 dark:bg-neutral-850 p-4 rounded-2xl">
            <FolderLock className="h-6 w-6 text-neutral-400" />
          </div>
        </div>
      </section>

      {/* 3. Operations & Infrastructure Splits */}
      <div className="grid lg:grid-cols-3 gap-8">
        
        {/* Operations telemetry column */}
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

        {/* Infrastructure health status */}
        <div className="space-y-6">
          <h3 className="text-sm font-bold uppercase tracking-wider text-neutral-400">System Infrastructure Health</h3>
          <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl p-6 shadow-2xs space-y-6">
            
            {/* Database details */}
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

            {/* Redis Cache */}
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

            {/* WebSockets */}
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

            {/* Hardware Telemetry (CPU & RAM) */}
            <div className="border-t border-neutral-100 dark:border-neutral-800/80 pt-4 space-y-4">
              {/* CPU Usage Meter */}
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px] font-semibold text-neutral-500">
                  <span className="flex items-center gap-1.5"><Cpu className="h-3.5 w-3.5" /> CPU Utilization</span>
                  <span className="font-mono">{stats.infrastructure.system.cpuUsage}%</span>
                </div>
                <div className="h-2 w-full bg-neutral-100 dark:bg-neutral-800 rounded-full overflow-hidden">
                  <div 
                    className="h-full bg-neutral-900 dark:bg-white rounded-full transition-all duration-500" 
                    style={{ width: `${stats.infrastructure.system.cpuUsage}%` }} 
                  />
                </div>
              </div>

              {/* Memory Usage Meter */}
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px] font-semibold text-neutral-500">
                  <span className="flex items-center gap-1.5"><Activity className="h-3.5 w-3.5" /> Memory (RAM) Allocation</span>
                  <span className="font-mono">{stats.infrastructure.system.memoryUsage}%</span>
                </div>
                <div className="h-2 w-full bg-neutral-100 dark:bg-neutral-800 rounded-full overflow-hidden">
                  <div 
                    className="h-full bg-neutral-900 dark:bg-white rounded-full transition-all duration-500" 
                    style={{ width: `${stats.infrastructure.system.memoryUsage}%` }} 
                  />
                </div>
                <p className="text-[9px] text-neutral-400 font-mono mt-1 text-right">
                  Used: {Math.round((stats.infrastructure.system.totalMemoryGB * stats.infrastructure.system.memoryUsage) / 100)}GB / {stats.infrastructure.system.totalMemoryGB}GB Total
                </p>
              </div>
            </div>

          </div>
        </div>

      </div>
    </div>
  );
}
