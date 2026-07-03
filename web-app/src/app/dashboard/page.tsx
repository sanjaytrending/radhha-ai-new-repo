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
  ArrowUpRight,
  Users,
  Activity,
  Shield,
  Layers,
  ArrowRightLeft,
  Smartphone
} from 'lucide-react';
import SecurityAlertsWidget from '@/components/dashboard/SecurityAlertsWidget';

// Import newly created premium reusable design components
import MetricCard from '@/components/ui/MetricCard';
import CircularProgress from '@/components/ui/CircularProgress';
import DataTable from '@/components/ui/DataTable';
import StatusBadge from '@/components/ui/StatusBadge';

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
  operations: {
    today_check_ins: number;
    today_check_outs: number;
    vip_guests: number;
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
  const [activeTab, setActiveTab] = useState<'operations' | 'infra' | 'automation' | 'logs'>('operations');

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

  // DataTable audit columns configuration
  const auditColumns = [
    {
      header: 'Timestamp',
      accessorKey: (log: AuditLog) => new Date(log.timestamp).toLocaleString(),
      sortable: true
    },
    {
      header: 'Operator',
      accessorKey: (log: AuditLog) => log.user_email || 'System / Hook'
    },
    {
      header: 'Action',
      accessorKey: (log: AuditLog) => (
        <span className="font-semibold text-neutral-900 dark:text-white">
          {log.action}
        </span>
      )
    },
    {
      header: 'Target Module',
      accessorKey: (log: AuditLog) => (
        <span className="uppercase text-[10px] font-bold">
          {log.entity_type}
        </span>
      )
    },
    {
      header: 'Details (Diff)',
      accessorKey: (log: AuditLog) => (
        <span className="truncate max-w-[250px] text-[10px] text-neutral-500 block" title={JSON.stringify(log.metadata)}>
          {JSON.stringify(log.metadata)}
        </span>
      )
    }
  ];

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Top Header Panel */}
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between border-b border-neutral-200 dark:border-neutral-800 pb-5">
        <div>
          <h1 className="text-xl font-bold tracking-tight">Radha PMS Control Center</h1>
          <p className="text-xs text-neutral-500">Live property management console, check-ins scheduler, and operational status logs.</p>
        </div>
      </div>

      {/* 6 Core KPI Metric Cards Grid */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-6">
        {/* 1. Today's Occupancy */}
        <MetricCard
          title="Occupancy"
          value={`${stats?.occupancy.percentage ?? 0}%`}
          icon={Building}
          description={`${stats?.occupancy.booked_rooms ?? 0} booked / ${stats?.occupancy.vacant_rooms ?? 0} vacant`}
          progressBar={{ percentage: stats?.occupancy.percentage ?? 0 }}
        />

        {/* 2. Today's Revenue */}
        <MetricCard
          title="Today's Revenue"
          value={stats?.revenue.amount_30_days != null
            ? `₹${Number(stats.revenue.amount_30_days).toLocaleString('en-IN')}`
            : '₹0'}
          icon={DollarSign}
          description="Rolling 30 days"
          iconClassName="text-emerald-500"
        />

        {/* 3. Check-ins Today */}
        <MetricCard
          title="Check-ins"
          value={stats?.operations.today_check_ins ?? 0}
          icon={Calendar}
          description="Arriving today"
          iconClassName="text-indigo-500"
        />

        {/* 4. Check-outs Today */}
        <MetricCard
          title="Check-outs"
          value={stats?.operations.today_check_outs ?? 0}
          icon={ArrowRightLeft}
          description="Departing today"
          iconClassName="text-blue-500"
        />

        {/* 5. VIP Guests */}
        <MetricCard
          title="VIP Guests"
          value={stats?.operations.vip_guests ?? 0}
          icon={Users}
          description="Agg. Spend ≥ ₹10k"
          iconClassName="text-amber-500"
        />

        {/* 6. Pending Tasks (Chats Queue) */}
        <MetricCard
          title="Pending Chats"
          value={stats?.chats.active_count ?? 0}
          icon={MessageSquare}
          description="Needs response"
          iconClassName="text-rose-500"
        />
      </div>

      {/* Specialized Category Tabs Navigation */}
      <div className="border-b border-neutral-200 dark:border-neutral-800">
        <nav className="flex space-x-6">
          {[
            { id: 'operations', label: 'Operations & Channels', icon: Building },
            { id: 'infra', label: 'Infrastructure Health', icon: Server },
            { id: 'automation', label: 'Automation Metrics', icon: Cpu },
            { id: 'logs', label: 'Audit Trails & Alerts', icon: Terminal }
          ].map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id as any)}
                className={`flex items-center gap-2 border-b-2 py-3 px-1 text-sm font-semibold transition-colors ${
                  activeTab === tab.id
                    ? 'border-indigo-600 text-indigo-600 dark:border-indigo-400 dark:text-indigo-400'
                    : 'border-transparent text-neutral-500 hover:text-neutral-900 dark:hover:text-white'
                }`}
              >
                <Icon className="h-4 w-4" />
                {tab.label}
              </button>
            );
          })}
        </nav>
      </div>

      {/* Tab Panels Contents */}
      <div className="mt-4">
        {/* Panel 1: Operations Overview & Booking Channels */}
        {activeTab === 'operations' && (
          <div className="grid gap-6 md:grid-cols-2">
            {/* Occupancy detailed breakdown */}
            <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-5 flex flex-col md:flex-row items-center justify-between gap-6 shadow-xs">
              <div className="space-y-4 flex-1 w-full">
                <h3 className="text-sm font-bold text-neutral-800 dark:text-white">Occupancy & Room Breakdown</h3>
                <div className="space-y-3">
                  <div className="flex justify-between text-xs border-b border-neutral-100 dark:border-neutral-900 pb-2">
                    <span className="text-neutral-500">Booked Rooms (Today)</span>
                    <span className="font-semibold text-neutral-800 dark:text-neutral-200">{stats?.occupancy.booked_rooms}</span>
                  </div>
                  <div className="flex justify-between text-xs border-b border-neutral-100 dark:border-neutral-900 pb-2">
                    <span className="text-neutral-500">Vacant Rooms (Today)</span>
                    <span className="font-semibold text-neutral-800 dark:text-neutral-200">{stats?.occupancy.vacant_rooms}</span>
                  </div>
                  <div className="flex justify-between text-xs border-b border-neutral-100 dark:border-neutral-900 pb-2">
                    <span className="text-neutral-500">Room Holds (Maintenance)</span>
                    <span className="font-semibold text-neutral-800 dark:text-neutral-200">{stats?.occupancy.blocked_rooms}</span>
                  </div>
                  <div className="flex justify-between text-xs border-b border-neutral-100 dark:border-neutral-900 pb-2">
                    <span className="text-neutral-500">Aggregated Total Rooms</span>
                    <span className="font-semibold text-neutral-800 dark:text-neutral-200">{stats?.occupancy.total_rooms}</span>
                  </div>
                </div>
              </div>
              
              {/* Premium CircularProgress Indicator */}
              <div className="flex-shrink-0">
                <CircularProgress 
                  value={stats?.occupancy.percentage ?? 0} 
                  size={140}
                  strokeWidth={12}
                  subLabel="Occupancy"
                  colorClass="text-indigo-600 dark:text-indigo-400"
                />
              </div>
            </div>

            {/* Channels Split */}
            <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-5 space-y-4 shadow-xs">
              <h3 className="text-sm font-bold text-neutral-800 dark:text-white">Booking Channels & Platforms</h3>
              <div className="grid grid-cols-2 gap-3">
                <div className="p-3 rounded-lg bg-neutral-50 dark:bg-neutral-900/50 border border-neutral-100 dark:border-neutral-900">
                  <span className="text-[10px] text-neutral-400 font-semibold uppercase">Walk-in & Staff</span>
                  <p className="text-base font-bold mt-1 text-neutral-800 dark:text-neutral-200">{walkInCount} Bookings</p>
                </div>
                <div className="p-3 rounded-lg bg-neutral-50 dark:bg-neutral-900/50 border border-neutral-100 dark:border-neutral-900">
                  <span className="text-[10px] text-neutral-400 font-semibold uppercase">Online & WhatsApp</span>
                  <p className="text-base font-bold mt-1 text-indigo-600 dark:text-indigo-400">{onlineCount} Bookings</p>
                </div>
              </div>
              <div className="text-[10px] font-mono text-neutral-500 dark:text-neutral-400 grid grid-cols-3 gap-2">
                <div>Website: {stats?.bookings.sources.website || 0}</div>
                <div>WhatsApp: {stats?.bookings.sources.whatsapp || 0}</div>
                <div>Walk-in: {stats?.bookings.sources.walk_in || 0}</div>
                <div>OTA Agents: {stats?.bookings.sources.ota || 0}</div>
                <div>Phone Call: {stats?.bookings.sources.phone_call || 0}</div>
                <div>Staff input: {stats?.bookings.sources.staff || 0}</div>
              </div>
            </div>
          </div>
        )}

        {/* Panel 2: Infrastructure Health */}
        {activeTab === 'infra' && (
          <div className="grid gap-6 md:grid-cols-3">
            {/* Database stats */}
            <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-5 space-y-3 shadow-xs">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold text-neutral-400 uppercase tracking-wider">PMS Database Connection</span>
                <Activity className="h-4 w-4 text-emerald-500" />
              </div>
              <div className="mt-2">
                <StatusBadge variant="success">Online</StatusBadge>
                <div className="text-xs text-neutral-500 mt-2.5">
                  Latency Response: <span className="font-mono text-neutral-800 dark:text-neutral-200">{health?.database.latency_ms} ms</span>
                </div>
              </div>
            </div>

            {/* Antivirus scanning details */}
            <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-5 space-y-3 shadow-xs">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold text-neutral-400 uppercase tracking-wider">ClamAV Antivirus Scanner</span>
                <Shield className="h-4 w-4 text-emerald-500" />
              </div>
              <div className="mt-2">
                <StatusBadge variant={health?.clamav.status === 'online' ? 'success' : 'warning'}>
                  {health?.clamav.status || 'Offline'}
                </StatusBadge>
                <div className="text-xs text-neutral-500 mt-2.5">
                  Engine Host: <span className="font-mono">{health?.clamav.host}:{health?.clamav.port}</span>
                </div>
              </div>
            </div>

            {/* Background Workers Queue */}
            <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-5 space-y-3 shadow-xs">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold text-neutral-400 uppercase tracking-wider">Background Worker Queue</span>
                <Layers className="h-4 w-4 text-indigo-500" />
              </div>
              <div className="mt-2 grid grid-cols-2 gap-2 text-xs font-mono">
                <div>Queued: {health?.background_queue.queued ?? 0}</div>
                <div>Processing: {health?.background_queue.processing ?? 0}</div>
                <div>Completed: {health?.background_queue.completed ?? 0}</div>
                <div>Failed: {health?.background_queue.failed ?? 0}</div>
              </div>
            </div>
          </div>
        )}

        {/* Panel 3: Automation Analytics (AI & WhatsApp costs) */}
        {activeTab === 'automation' && (
          <div className="grid gap-6 md:grid-cols-2">
            {/* AI RAG usage */}
            <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-5 space-y-4 shadow-xs">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-neutral-800 dark:text-white">AI Concierge & RAG Execution Logs</h3>
                <Cpu className="h-4 w-4 text-indigo-500" />
              </div>
              <div className="space-y-3">
                <div className="flex justify-between text-xs border-b border-neutral-100 dark:border-neutral-900 pb-2">
                  <span className="text-neutral-500">Executions (Last 30 Days)</span>
                  <span className="font-bold text-neutral-800 dark:text-neutral-200">{stats?.ai_metrics.executions_30_days}</span>
                </div>
                <div className="flex justify-between text-xs border-b border-neutral-100 dark:border-neutral-900 pb-2">
                  <span className="text-neutral-500">Cumulative Cost (USD)</span>
                  <span className="font-bold text-emerald-500 font-mono">${stats?.ai_metrics.cost_usd}</span>
                </div>
              </div>
            </div>

            {/* WhatsApp rate tier billing */}
            <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-5 space-y-4 shadow-xs">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-neutral-800 dark:text-white">Meta WhatsApp Gateway Pricing</h3>
                <Smartphone className="h-4 w-4 text-emerald-500" />
              </div>
              <div className="space-y-3">
                <div className="flex justify-between text-xs border-b border-neutral-100 dark:border-neutral-900 pb-2">
                  <span className="text-neutral-500">Notifications Sent (Last 30 Days)</span>
                  <span className="font-bold text-neutral-800 dark:text-neutral-200">{stats?.whatsapp_metrics.messages_30_days}</span>
                </div>
                <div className="flex justify-between text-xs border-b border-neutral-100 dark:border-neutral-900 pb-2">
                  <span className="text-neutral-500">Total Meta Cost (USD)</span>
                  <span className="font-bold text-emerald-500 font-mono">${stats?.whatsapp_metrics.cost_usd}</span>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Panel 4: Security Alerts & Monospace Audit Trails */}
        {activeTab === 'logs' && (
          <div className="space-y-6">
            {/* Security Alerts Widget */}
            {session && session.user && ((session.user as any).role === 'Hotel Admin' || (session.user as any).role === 'Super Admin') && (
              <SecurityAlertsWidget 
                hotelId={(session.user as any).hotel_id} 
                sessionToken={(session.user as any).sessionToken} 
                userRole={(session.user as any).role} 
              />
            )}

            {/* Audit Logs Table wrapper with premium DataTable */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Terminal className="h-4.5 w-4.5 text-neutral-400" />
                  <h3 className="text-xs font-bold uppercase tracking-wider text-neutral-400">PMS Operations Audit Trails</h3>
                </div>
              </div>
              <DataTable
                columns={auditColumns}
                data={auditLogs}
                searchPlaceholder="Search audit events (e.g. login, insert)..."
                searchKey="action"
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
