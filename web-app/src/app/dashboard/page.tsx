'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useSession } from 'next-auth/react';
import { 
  Building, 
  DollarSign, 
  Calendar, 
  MessageSquare, 
  Server,
  Terminal,
  Cpu,
  Users,
  Compass,
  ArrowUpRight,
  Monitor
} from 'lucide-react';
import SecurityAlertsWidget from '@/components/dashboard/SecurityAlertsWidget';


interface DashboardStats {
  occupancy: {
    total_rooms: number;
    booked_rooms: number;
    blocked_rooms: number;
    vacant_rooms: number;
    percentage: number;
  };
  bookings: {
    count_30_days: number;
    sources: {
      website: number;
      whatsapp: number;
      staff: number;
      walk_in: number;
      phone_call: number;
      ota: number;
    };
  };
  revenue: {
    amount_30_days: number;
  };
  chats: {
    active_count: number;
  };
  ai_metrics: {
    executions_30_days: number;
    cost_usd: number;
  };
  whatsapp_metrics: {
    messages_30_days: number;
    cost_usd: number;
  };
}

interface HealthStatus {
  database: {
    status: string;
    latency_ms: number;
  };
  clamav: {
    status: string;
    host: string;
    port: number;
  };
  background_queue: {
    status: string;
    queued: number;
    processing: number;
    completed: number;
    failed: number;
  };
  timestamp: string;
}

interface AuditLog {
  id: string;
  user_email: string | null;
  action: string;
  entity_type: string;
  entity_id: string;
  metadata: any;
  timestamp: string;
}


export default function DashboardOverview() {
  const router = useRouter();
  const { data: session } = useSession();
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [loading, setLoading] = useState(true);

  const hotelId = (session?.user as any)?.hotel_id;

  useEffect(() => {
    if (!hotelId) return; // Wait for session to resolve

    async function loadDashboardData() {
      try {
        const statsRes = await fetch(`/api/dashboard/stats?hotel_id=${hotelId}`);
        const statsData = await statsRes.json();
        
        const healthRes = await fetch(`/api/dashboard/health?hotel_id=${hotelId}`);
        const healthData = await healthRes.json();

        const auditRes = await fetch(`/api/dashboard/audit-logs?hotel_id=${hotelId}`);
        const auditData = await auditRes.json();

        if (statsData.success) setStats(statsData.stats);
        if (healthData.success) setHealth(healthData.health);
        if (auditData.success) setAuditLogs(auditData.audit_logs);
      } catch (err) {
        console.error('[Dashboard Ingest Failed]:', err);
      } finally {
        setLoading(false);
      }
    }

    loadDashboardData();
    const interval = setInterval(loadDashboardData, 15000);
    return () => clearInterval(interval);
  }, [hotelId]);





  if (loading) {
    return (
      <div className="flex h-64 items-center justify-center text-xs text-neutral-500 font-mono">
        Syncing Property Management System metrics...
      </div>
    );
  }

  // Calculate Walk-in + Phone vs Online Booking ratios
  const walkInCount = (stats?.bookings.sources.walk_in || 0) + (stats?.bookings.sources.phone_call || 0) + (stats?.bookings.sources.staff || 0);
  const onlineCount = (stats?.bookings.sources.website || 0) + (stats?.bookings.sources.whatsapp || 0) + (stats?.bookings.sources.ota || 0);

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Top Header & Keyboard Shortcuts Panel */}
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between border-b border-neutral-200 dark:border-neutral-800 pb-5">
        <div>
          <h1 className="text-xl font-bold tracking-tight">Radha PMS Control Center</h1>
          <p className="text-xs text-neutral-500">Live property management console, check-ins scheduler, and operational status logs.</p>
        </div>

        {/* Dense Shortcut Reference bar */}
        <div className="flex flex-wrap items-center gap-2 bg-neutral-100 dark:bg-neutral-900 px-3 py-1.5 rounded-lg border border-neutral-200/50 dark:border-neutral-800/80 text-[10px] text-neutral-500 font-mono">
          <span className="font-semibold text-neutral-400">Receptionist Hotkeys:</span>
          <span><kbd className="bg-white dark:bg-neutral-800 px-1 border rounded shadow-xs">Ctrl+Shift+C</kbd> Calendar</span>
          <span><kbd className="bg-white dark:bg-neutral-800 px-1 border rounded shadow-xs">Ctrl+Shift+D</kbd> Overview</span>
          <span><kbd className="bg-white dark:bg-neutral-800 px-1 border rounded shadow-xs">Ctrl+Shift+L</kbd> Live Chats</span>
          <span><kbd className="bg-white dark:bg-neutral-800 px-1 border rounded shadow-xs">Ctrl+K</kbd> Search</span>
        </div>
      </div>

      {/* Operations Overview: High-Density 5-Column Grid */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {/* Occupancy Status Card */}
        <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-4 shadow-xs">
          <div className="flex items-center justify-between text-neutral-400">
            <span className="text-[10px] font-semibold uppercase tracking-wider">Occupancy Status</span>
            <Building className="h-4 w-4" />
          </div>
          <div className="mt-2">
            <span className="text-xl font-bold">{stats?.occupancy.percentage ?? 0}%</span>
            <div className="mt-1 text-[10px] text-neutral-500 font-mono">
              {stats?.occupancy.booked_rooms ?? 0} Booked | {stats?.occupancy.vacant_rooms ?? 0} Vacant
            </div>
          </div>
          <div className="mt-3.5 h-1.5 w-full rounded-full bg-neutral-100 dark:bg-neutral-900 overflow-hidden">
            <div 
              className="h-full bg-neutral-900 dark:bg-white rounded-full transition-all"
              style={{ width: `${stats?.occupancy.percentage}%` }}
            />
          </div>
        </div>

        {/* Room Revenue Card */}
        <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-4 shadow-xs">
          <div className="flex items-center justify-between text-neutral-400">
            <span className="text-[10px] font-semibold uppercase tracking-wider">Revenue (30d)</span>
            <DollarSign className="h-4 w-4" />
          </div>
          <div className="mt-2">
            <span className="text-xl font-bold">
              {stats?.revenue.amount_30_days != null
                ? `₹${Number(stats.revenue.amount_30_days).toLocaleString('en-IN')}`
                : '₹0'}
            </span>
            <div className="mt-1 text-[10px] text-neutral-500 font-mono">
              Inc. taxes, less discounts
            </div>
          </div>
          <div className="mt-3 text-[10px] text-neutral-400 font-mono">
            Last 30 days
          </div>
        </div>

        {/* Active Bookings Card */}
        <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-4 shadow-xs">
          <div className="flex items-center justify-between text-neutral-400">
            <span className="text-[10px] font-semibold uppercase tracking-wider">Total Bookings (30d)</span>
            <Calendar className="h-4 w-4" />
          </div>
          <div className="mt-2">
            <span className="text-xl font-bold">{stats?.bookings.count_30_days}</span>
            <div className="mt-1 text-[10px] text-neutral-500 font-mono">
              {walkInCount} Walk-in/Call | {onlineCount} Online
            </div>
          </div>
          <div className="mt-3">
            <button 
              onClick={() => router.push('/dashboard/bookings/calendar')}
              className="inline-flex items-center text-[10px] font-bold text-neutral-900 hover:text-neutral-700 dark:text-white dark:hover:text-neutral-300"
            >
              Open Scheduler <ArrowUpRight className="ml-0.5 h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Active Communications Queue */}
        <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-4 shadow-xs">
          <div className="flex items-center justify-between text-neutral-400">
            <span className="text-[10px] font-semibold uppercase tracking-wider">Active Chat Queues</span>
            <MessageSquare className="h-4 w-4" />
          </div>
          <div className="mt-2">
            <span className="text-xl font-bold">{stats?.chats.active_count}</span>
            <div className="mt-1 text-[10px] text-neutral-500 font-mono">
              Guests waiting for response
            </div>
          </div>
          <div className="mt-3">
            <button 
              onClick={() => router.push('/dashboard/chats')}
              className="inline-flex items-center text-[10px] font-bold text-neutral-900 hover:text-neutral-700 dark:text-white dark:hover:text-neutral-300"
            >
              View Message Queues <ArrowUpRight className="ml-0.5 h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Room Block / Holds Card */}
        <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-4 shadow-xs">
          <div className="flex items-center justify-between text-neutral-400">
            <span className="text-[10px] font-semibold uppercase tracking-wider">Room Holds</span>
            <Building className="h-4 w-4" />
          </div>
          <div className="mt-2">
            <span className="text-xl font-bold">{stats?.occupancy.blocked_rooms}</span>
            <div className="mt-1 text-[10px] text-neutral-500 font-mono">
              Maintenance or Cleaning
            </div>
          </div>
          <div className="mt-3">
            <button 
              onClick={() => router.push('/dashboard/bookings/calendar')}
              className="inline-flex items-center text-[10px] font-bold text-neutral-900 hover:text-neutral-700 dark:text-white dark:hover:text-neutral-300"
            >
              Manage holds <ArrowUpRight className="ml-0.5 h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Grid: Infrastructure Logs vs Support Analytics */}
      <div className="grid gap-6 md:grid-cols-2">
        {/* System Health / Operations Monitor (Database, AV, Worker Queue) */}
        <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-5 shadow-xs space-y-4">
          <div className="flex items-center justify-between border-b border-neutral-100 dark:border-neutral-900 pb-3">
            <h2 className="text-xs font-bold uppercase tracking-wider text-neutral-400">Hotel Infrastructure Health</h2>
            <Server className="h-4 w-4 text-neutral-400" />
          </div>

          <div className="grid gap-3 grid-cols-3">
            {/* Database */}
            <div className="rounded-lg bg-neutral-50 dark:bg-neutral-900/50 p-3 text-center border border-neutral-100 dark:border-neutral-900/50">
              <span className="text-[9px] font-semibold text-neutral-400 uppercase tracking-wider">PMS Database</span>
              <p className="text-xs font-bold text-emerald-600 dark:text-emerald-400 mt-1">ONLINE</p>
              <span className="text-[9px] text-neutral-400 font-mono">{health?.database.latency_ms}ms latency</span>
            </div>

            {/* ClamAV network node */}
            <div className="rounded-lg bg-neutral-50 dark:bg-neutral-900/50 p-3 text-center border border-neutral-100 dark:border-neutral-900/50">
              <span className="text-[9px] font-semibold text-neutral-400 uppercase tracking-wider">Antivirus Scanner</span>
              <p className={`text-xs font-bold mt-1 ${health?.clamav.status === 'online' ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-500'}`}>
                {health?.clamav.status.toUpperCase()}
              </p>
              <span className="text-[9px] text-neutral-400 font-mono">Media Scan Engine</span>
            </div>

            {/* Background Workers Queue */}
            <div className="rounded-lg bg-neutral-50 dark:bg-neutral-900/50 p-3 text-center border border-neutral-100 dark:border-neutral-900/50">
              <span className="text-[9px] font-semibold text-neutral-400 uppercase tracking-wider">Worker Queue</span>
              <p className="text-xs font-bold text-neutral-800 dark:text-neutral-200 mt-1">
                {health ? (health.background_queue.queued + health.background_queue.processing) : 0}
              </p>
              <span className="text-[9px] text-neutral-400 font-mono">Active Jobs</span>
            </div>
          </div>
        </div>

        {/* Automation Status (AI Supporting Operations Panel) */}
        <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-5 shadow-xs space-y-4">
          <div className="flex items-center justify-between border-b border-neutral-100 dark:border-neutral-900 pb-3">
            <h2 className="text-xs font-bold uppercase tracking-wider text-neutral-400">Automated Concierge Logs (AI/WhatsApp)</h2>
            <Cpu className="h-4 w-4 text-neutral-400" />
          </div>

          <div className="space-y-3">
            <div className="flex items-center justify-between text-xs rounded-lg border border-neutral-100 dark:border-neutral-900/60 p-3">
              <div>
                <p className="font-semibold text-neutral-800 dark:text-neutral-200">RAG Document Matches (30d)</p>
                <p className="text-[10px] text-neutral-500">{stats?.ai_metrics.executions_30_days} queries executed</p>
              </div>
              <div className="text-right">
                <span className="font-bold text-neutral-800 dark:text-neutral-200 block">${stats?.ai_metrics.cost_usd}</span>
                <span className="text-[9px] text-neutral-400 font-mono">Token billing</span>
              </div>
            </div>

            <div className="flex items-center justify-between text-xs rounded-lg border border-neutral-100 dark:border-neutral-900/60 p-3">
              <div>
                <p className="font-semibold text-neutral-800 dark:text-neutral-200">WhatsApp Dispatch (30d)</p>
                <p className="text-[10px] text-neutral-500">{stats?.whatsapp_metrics.messages_30_days} API notifications</p>
              </div>
              <div className="text-right">
                <span className="font-bold text-neutral-800 dark:text-neutral-200 block">${stats?.whatsapp_metrics.cost_usd}</span>
                <span className="text-[9px] text-neutral-400 font-mono">Meta rate tier</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Security Incident Alerts Widget */}
      {session && session.user && ((session.user as any).role === 'Hotel Admin' || (session.user as any).role === 'Super Admin') && (
        <SecurityAlertsWidget 
          hotelId={(session.user as any).hotel_id} 
          sessionToken={(session.user as any).sessionToken} 
          userRole={(session.user as any).role} 
        />
      )}

      {/* Audit Logs Viewer Module: Dense Monospace log */}
      <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-5 shadow-xs">
        <div className="flex items-center justify-between border-b border-neutral-100 dark:border-neutral-900 pb-3 mb-3">
          <div className="flex items-center gap-2">
            <Terminal className="h-4 w-4 text-neutral-400" />
            <h2 className="text-xs font-bold uppercase tracking-wider text-neutral-400">PMS Operations Audit Trails</h2>
          </div>
          <span className="text-[10px] text-neutral-400 font-mono">Real-time system events logging</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-[11px] border-collapse font-mono">
            <thead>
              <tr className="border-b border-neutral-200 dark:border-neutral-800 text-neutral-400/80">
                <th className="py-2 font-medium">Timestamp</th>
                <th className="py-2 font-medium">Operator</th>
                <th className="py-2 font-medium">Action</th>
                <th className="py-2 font-medium">Target Module</th>
                <th className="py-2 font-medium">Details (Diff)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100 dark:divide-neutral-900 text-neutral-700 dark:text-neutral-300">
              {auditLogs.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-4 text-center text-neutral-500">No operational audit logs synced.</td>
                </tr>
              ) : (
                auditLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-neutral-50/50 dark:hover:bg-neutral-900/10">
                    <td className="py-2">{new Date(log.timestamp).toLocaleString()}</td>
                    <td className="py-2 truncate max-w-[120px]" title={log.user_email || 'System'}>{log.user_email || 'System / Hook'}</td>
                    <td className="py-2 font-semibold text-neutral-900 dark:text-white">{log.action}</td>
                    <td className="py-2 uppercase text-[10px] font-bold">{log.entity_type}</td>
                    <td className="py-2 truncate max-w-[250px] text-[10px] text-neutral-500" title={JSON.stringify(log.metadata)}>
                      {JSON.stringify(log.metadata)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
