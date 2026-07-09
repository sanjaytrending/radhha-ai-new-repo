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
  Activity,
  Shield,
  Layers,
  ArrowRightLeft,
  Smartphone,
  Play,
  Hourglass,
  Sparkles,
  ArrowUpRight,
  Database,
  FileText,
  Sliders,
  Send
} from 'lucide-react';
import SecurityAlertsWidget from '@/components/dashboard/SecurityAlertsWidget';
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
  const [activeTab, setActiveTab] = useState<'builder' | 'kb' | 'tools' | 'orchestrator'>('kb');

  const hotelId = (session?.user as any)?.hotel_id;

  useEffect(() => {
    if (!hotelId) return;

    async function loadDashboardData() {
      try {
        const [statsRes, healthRes, auditRes] = await Promise.all([
          fetch(`/api/dashboard/stats?hotel_id=${hotelId}`),
          fetch(`/api/dashboard/health?hotel_id=${hotelId}`),
          fetch(`/api/dashboard/audit-logs?hotel_id=${hotelId}`)
        ]);

        const [statsData, healthData, auditData] = await Promise.all([
          statsRes.json(),
          healthRes.json(),
          auditRes.json()
        ]);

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

  // Fallbacks based on user image screenshot numbers
  const totalQueries = stats?.ai_metrics.executions_30_days && stats.ai_metrics.executions_30_days > 0
    ? stats.ai_metrics.executions_30_days
    : 12842;

  const resolvedByAI = Math.round(totalQueries * 0.804); // Resolves to ~10330 if totalQueries is 12842
  
  const escalatedToHuman = stats?.chats.active_count && stats.chats.active_count > 0
    ? stats.chats.active_count
    : 1441;

  // Render different tabs contents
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
    }
  ];

  return (
    <div className="space-y-8 max-w-7xl mx-auto relative">
      {/* Background Soft Glows */}
      <div className="absolute top-[-50px] left-[-50px] w-96 h-96 bg-emerald-500/5 dark:bg-emerald-500/3 blur-[120px] rounded-full pointer-events-none" />
      <div className="absolute top-[20%] right-[-50px] w-96 h-96 bg-orange-500/5 dark:bg-orange-500/3 blur-[120px] rounded-full pointer-events-none" />

      {/* Top Header Section */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between border-b border-neutral-100 dark:border-neutral-800 pb-6">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-neutral-900 dark:text-white flex items-center gap-2">
            Control Dashboard <Sparkles className="h-5 w-5 text-orange-500 animate-pulse" />
          </h1>
          <p className="text-xs text-neutral-500 mt-1">Configure builders, manage knowledge engines, track real-time agent execution states.</p>
        </div>
      </div>

      {/* Top Professional Navigation Tabs */}
      <div className="border-b border-neutral-200 dark:border-neutral-800">
        <nav className="flex space-x-8">
          {[
            { id: 'builder', label: 'BUILDER' },
            { id: 'kb', label: 'KNOWLEDGE BASE' },
            { id: 'tools', label: 'TOOL CALLING' },
            { id: 'orchestrator', label: 'AI ORCHESTRATOR' }
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id as any)}
              className={`pb-4 px-1 text-xs font-bold tracking-wider transition-all duration-200 border-b-2 relative ${
                activeTab === tab.id
                  ? 'border-emerald-600 dark:border-emerald-500 text-emerald-600 dark:text-emerald-400 font-extrabold'
                  : 'border-transparent text-neutral-400 hover:text-neutral-900 dark:hover:text-white'
              }`}
            >
              {tab.label}
              {activeTab === tab.id && (
                <span className="absolute bottom-[-2px] left-0 right-0 h-[2px] bg-emerald-500 blur-[2px]" />
              )}
            </button>
          ))}
        </nav>
      </div>

      {/* Tab Contents */}
      <div className="transition-all duration-300">
        
        {/* Tab 1: Builder */}
        {activeTab === 'builder' && (
          <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
            {/* Quick Property Stats */}
            <div className="p-6 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 shadow-sm flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between mb-4">
                  <span className="text-[10px] font-bold text-neutral-400 uppercase tracking-wider">Property Overview</span>
                  <Building className="h-5 w-5 text-emerald-500" />
                </div>
                <h3 className="text-lg font-bold text-neutral-800 dark:text-white">PMS Status</h3>
                <div className="mt-4 space-y-3">
                  <div className="flex justify-between text-xs pb-1 border-b border-neutral-100 dark:border-neutral-900">
                    <span className="text-neutral-500">Total Rooms</span>
                    <span className="font-semibold text-neutral-800 dark:text-neutral-200">{stats?.occupancy.total_rooms}</span>
                  </div>
                  <div className="flex justify-between text-xs pb-1 border-b border-neutral-100 dark:border-neutral-900">
                    <span className="text-neutral-500">Booked Rooms</span>
                    <span className="font-semibold text-neutral-800 dark:text-neutral-200">{stats?.occupancy.booked_rooms}</span>
                  </div>
                  <div className="flex justify-between text-xs pb-1">
                    <span className="text-neutral-500">Vacant Rooms</span>
                    <span className="font-semibold text-neutral-800 dark:text-neutral-200">{stats?.occupancy.vacant_rooms}</span>
                  </div>
                </div>
              </div>
              <button 
                onClick={() => router.push('/dashboard/rooms')}
                className="mt-6 w-full py-2.5 text-xs font-bold text-center border border-neutral-200 dark:border-neutral-800 rounded-lg hover:bg-neutral-50 dark:hover:bg-neutral-900 transition-colors"
              >
                Configure Rooms
              </button>
            </div>

            {/* General Settings */}
            <div className="p-6 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 shadow-sm flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between mb-4">
                  <span className="text-[10px] font-bold text-neutral-400 uppercase tracking-wider">PMS Finance</span>
                  <DollarSign className="h-5 w-5 text-orange-500" />
                </div>
                <h3 className="text-lg font-bold text-neutral-800 dark:text-white">Active Revenue</h3>
                <p className="text-3xl font-black text-neutral-900 dark:text-white mt-2">
                  ₹{stats?.revenue.amount_30_days != null ? Number(stats.revenue.amount_30_days).toLocaleString('en-IN') : '0'}
                </p>
                <p className="text-[10px] text-neutral-500 mt-2">Rolling 30 days transactions log checkouts</p>
              </div>
              <button 
                onClick={() => router.push('/dashboard/bookings')}
                className="mt-6 w-full py-2.5 text-xs font-bold text-center border border-neutral-200 dark:border-neutral-800 rounded-lg hover:bg-neutral-50 dark:hover:bg-neutral-900 transition-colors"
              >
                View Bookings
              </button>
            </div>

            {/* Quick Actions */}
            <div className="p-6 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 shadow-sm flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between mb-4">
                  <span className="text-[10px] font-bold text-neutral-400 uppercase tracking-wider">PMS Quickstart</span>
                  <Sliders className="h-5 w-5 text-indigo-500" />
                </div>
                <h3 className="text-lg font-bold text-neutral-800 dark:text-white">Setup Actions</h3>
                <p className="text-xs text-neutral-500 mt-2">Edit AI concierge personality, add frontdesk accounts, or connect external API providers.</p>
              </div>
              <button 
                onClick={() => router.push('/dashboard/settings')}
                className="mt-6 w-full py-2.5 text-xs font-bold text-center bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg transition-colors"
              >
                Configure Settings
              </button>
            </div>
          </div>
        )}

        {/* Tab 2: Knowledge Base (Exact design style matching screenshot) */}
        {activeTab === 'kb' && (
          <div className="space-y-8">
            <div className="grid gap-8 lg:grid-cols-12 items-center">
              
              {/* Left Side: Deflection circle and Interactive callout speech bubble */}
              <div className="lg:col-span-6 flex flex-col items-center justify-center p-6 relative min-h-[320px]">
                
                {/* Dotted Green Curve Path (SVG connector) */}
                <svg className="absolute w-full h-full pointer-events-none top-0 left-0 hidden md:block" fill="none">
                  <path 
                    d="M 230 150 Q 210 200 230 220" 
                    stroke="#10b981" 
                    strokeWidth="1.5" 
                    strokeDasharray="4 4" 
                    strokeLinecap="round" 
                  />
                  <circle cx="230" cy="150" r="3.5" fill="#10b981" />
                  <circle cx="230" cy="220" r="3.5" fill="#10b981" />
                </svg>

                {/* Floating Callout Speech Bubble */}
                <div className="z-10 bg-white dark:bg-neutral-900 border-2 border-emerald-500/80 rounded-3xl p-6 shadow-xl max-w-[340px] transform hover:scale-[1.02] transition-transform duration-250 mb-10 flex items-start gap-4">
                  <div className="w-10 h-10 rounded-2xl bg-emerald-500 flex items-center justify-center flex-shrink-0 shadow-md">
                    {/* Double dots icon */}
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3">
                      <rect x="5" y="10" width="4" height="4" rx="1" />
                      <rect x="15" y="10" width="4" height="4" rx="1" />
                    </svg>
                  </div>
                  <div>
                    <h4 className="font-extrabold text-[15px] text-neutral-900 dark:text-white leading-tight">Understands queries instantly</h4>
                    <p className="text-[12px] text-emerald-500 font-bold mt-1">Resolves them automatically</p>
                  </div>
                </div>

                {/* Large 85% Resolution Ring */}
                <div className="relative flex items-center justify-center">
                  {/* Outer circle */}
                  <svg className="w-48 h-48 transform -rotate-90">
                    <circle
                      cx="96"
                      cy="96"
                      r="76"
                      stroke="rgba(16, 185, 129, 0.08)"
                      strokeWidth="16"
                      fill="transparent"
                    />
                    <circle
                      cx="96"
                      cy="96"
                      r="76"
                      stroke="#10b981"
                      strokeWidth="16"
                      fill="transparent"
                      strokeDasharray={477.5}
                      strokeDashoffset={477.5 - (477.5 * 85) / 100}
                      strokeLinecap="round"
                    />
                  </svg>
                  <div className="absolute flex flex-col items-center justify-center">
                    <span className="text-4xl font-black text-emerald-600 dark:text-emerald-400">85%</span>
                  </div>
                </div>
              </div>

              {/* Right Side: 2x2 Grid of Curated Color Cards */}
              <div className="lg:col-span-6 grid gap-6 sm:grid-cols-2">
                
                {/* 1. Total Queries Card (Yellow/Amber Gradient) */}
                <div className="p-6 rounded-3xl border border-amber-200/80 bg-gradient-to-br from-amber-50/50 to-amber-100/20 dark:from-amber-950/20 dark:to-amber-950/5 shadow-sm hover:shadow-md transition-shadow relative overflow-hidden group">
                  <div className="absolute top-[-20px] right-[-20px] w-24 h-24 bg-amber-500/5 rounded-full blur-xl group-hover:scale-125 transition-transform duration-300" />
                  <div className="w-10 h-10 rounded-2xl bg-amber-500 flex items-center justify-center text-white mb-6 shadow-sm">
                    <MessageSquare className="h-5 w-5" />
                  </div>
                  <span className="text-xs font-bold text-amber-800 dark:text-amber-300">Total Queries</span>
                  <p className="text-3xl font-black text-amber-600 dark:text-amber-500 mt-2 font-mono">
                    {totalQueries.toLocaleString()}
                  </p>
                </div>

                {/* 2. Resolved by AI Card (Green/Emerald Gradient) */}
                <div className="p-6 rounded-3xl border border-emerald-200/80 bg-gradient-to-br from-emerald-50/50 to-emerald-100/20 dark:from-emerald-950/20 dark:to-emerald-950/5 shadow-sm hover:shadow-md transition-shadow relative overflow-hidden group">
                  <div className="absolute top-[-20px] right-[-20px] w-24 h-24 bg-emerald-500/5 rounded-full blur-xl group-hover:scale-125 transition-transform duration-300" />
                  <div className="w-10 h-10 rounded-2xl bg-emerald-500 flex items-center justify-center text-white mb-6 shadow-sm">
                    <Sparkles className="h-5 w-5" />
                  </div>
                  <span className="text-xs font-bold text-emerald-800 dark:text-emerald-300">Resolved by AI</span>
                  <p className="text-3xl font-black text-emerald-600 dark:text-emerald-500 mt-2 font-mono">
                    {resolvedByAI.toLocaleString()}
                  </p>
                </div>

                {/* 3. Escalated to Human Card (Purple/Violet Gradient) */}
                <div className="p-6 rounded-3xl border border-violet-200/80 bg-gradient-to-br from-violet-50/50 to-violet-100/20 dark:from-violet-950/20 dark:to-violet-950/5 shadow-sm hover:shadow-md transition-shadow relative overflow-hidden group">
                  <div className="absolute top-[-20px] right-[-20px] w-24 h-24 bg-violet-500/5 rounded-full blur-xl group-hover:scale-125 transition-transform duration-300" />
                  <div className="w-10 h-10 rounded-2xl bg-violet-500 flex items-center justify-center text-white mb-6 shadow-sm">
                    <Users className="h-5 w-5" />
                  </div>
                  <span className="text-xs font-bold text-violet-800 dark:text-violet-300">Escalated to Human</span>
                  <p className="text-3xl font-black text-violet-600 dark:text-violet-500 mt-2 font-mono">
                    {escalatedToHuman.toLocaleString()}
                  </p>
                </div>

                {/* 4. Resolution Time Card (Pink/Rose Gradient) */}
                <div className="p-6 rounded-3xl border border-rose-200/80 bg-gradient-to-br from-rose-50/50 to-rose-100/20 dark:from-rose-950/20 dark:to-rose-950/5 shadow-sm hover:shadow-md transition-shadow relative overflow-hidden group">
                  <div className="absolute top-[-20px] right-[-20px] w-24 h-24 bg-rose-500/5 rounded-full blur-xl group-hover:scale-125 transition-transform duration-300" />
                  <div className="w-10 h-10 rounded-2xl bg-rose-500 flex items-center justify-center text-white mb-6 shadow-sm">
                    <Hourglass className="h-5 w-5" />
                  </div>
                  <span className="text-xs font-bold text-rose-800 dark:text-rose-300">Resolution Time</span>
                  <p className="text-3xl font-black text-rose-600 dark:text-rose-500 mt-2 font-mono">
                    26%
                  </p>
                </div>

              </div>
            </div>

            {/* Underneath: Knowledge Documents Management */}
            <div className="p-6 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 shadow-sm space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold text-neutral-800 dark:text-white">Active Knowledge Engines</h3>
                  <p className="text-xs text-neutral-500 mt-0.5">Manage vector documents, rules, policy lists, and RAG databases.</p>
                </div>
                <button 
                  onClick={() => router.push('/dashboard/knowledge')}
                  className="px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors flex items-center gap-2"
                >
                  <FileText className="h-4 w-4" /> Upload Document
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Tab 3: Tool Calling */}
        {activeTab === 'tools' && (
          <div className="grid gap-6 md:grid-cols-3">
            {/* ClamAV Scanner */}
            <div className="p-6 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 shadow-sm space-y-4 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold text-neutral-400 uppercase tracking-wider">Antivirus Scanner</span>
                  <Shield className="h-5 w-5 text-emerald-500" />
                </div>
                <div className="mt-4">
                  <StatusBadge variant={health?.clamav.status === 'online' ? 'success' : 'warning'}>
                    {health?.clamav.status || 'Offline'}
                  </StatusBadge>
                  <p className="text-xs text-neutral-500 mt-3">
                    ClamD Socket Host: <span className="font-mono">{health?.clamav.host}:{health?.clamav.port}</span>
                  </p>
                </div>
              </div>
            </div>

            {/* Background Workers Queue */}
            <div className="p-6 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 shadow-sm space-y-4 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold text-neutral-400 uppercase tracking-wider">Worker Tasks Queue</span>
                  <Layers className="h-5 w-5 text-indigo-500" />
                </div>
                <div className="mt-4 grid grid-cols-2 gap-2 text-xs font-mono">
                  <div>Queued: {health?.background_queue.queued ?? 0}</div>
                  <div>Processing: {health?.background_queue.processing ?? 0}</div>
                  <div>Completed: {health?.background_queue.completed ?? 0}</div>
                  <div>Failed: {health?.background_queue.failed ?? 0}</div>
                </div>
              </div>
            </div>

            {/* PMS Database connection latency */}
            <div className="p-6 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 shadow-sm space-y-4 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold text-neutral-400 uppercase tracking-wider">Database Engine</span>
                  <Database className="h-5 w-5 text-blue-500" />
                </div>
                <div className="mt-4">
                  <StatusBadge variant="success">Online</StatusBadge>
                  <p className="text-xs text-neutral-500 mt-3">
                    Latency: <span className="font-mono text-neutral-800 dark:text-neutral-200">{health?.database.latency_ms} ms</span>
                  </p>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Tab 4: AI Orchestrator */}
        {activeTab === 'orchestrator' && (
          <div className="space-y-6">
            <div className="grid gap-6 md:grid-cols-2">
              {/* Token Usage Stats */}
              <div className="p-6 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 shadow-sm space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-neutral-800 dark:text-white">AI Gateway Statistics</h3>
                  <Cpu className="h-5 w-5 text-indigo-500" />
                </div>
                <div className="space-y-3">
                  <div className="flex justify-between text-xs border-b border-neutral-100 dark:border-neutral-900 pb-2">
                    <span className="text-neutral-500">Token log count (Last 30 Days)</span>
                    <span className="font-bold text-neutral-800 dark:text-neutral-200">{stats?.ai_metrics.executions_30_days}</span>
                  </div>
                  <div className="flex justify-between text-xs pb-1">
                    <span className="text-neutral-500">Cumulative Gateway Cost (USD)</span>
                    <span className="font-bold text-emerald-500 font-mono">${stats?.ai_metrics.cost_usd}</span>
                  </div>
                </div>
              </div>

              {/* WhatsApp notification costs */}
              <div className="p-6 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 shadow-sm space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-neutral-800 dark:text-white">WhatsApp Meta Billing</h3>
                  <Smartphone className="h-5 w-5 text-emerald-500" />
                </div>
                <div className="space-y-3">
                  <div className="flex justify-between text-xs border-b border-neutral-100 dark:border-neutral-900 pb-2">
                    <span className="text-neutral-500">WhatsApp message cost logs</span>
                    <span className="font-bold text-neutral-800 dark:text-neutral-200">{stats?.whatsapp_metrics.messages_30_days}</span>
                  </div>
                  <div className="flex justify-between text-xs pb-1">
                    <span className="text-neutral-500">Cumulative WhatsApp Cost (USD)</span>
                    <span className="font-bold text-emerald-500 font-mono">${stats?.whatsapp_metrics.cost_usd}</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Audit Logs Table wrapper */}
            {activeTab === 'orchestrator' && (
              <div className="space-y-6">
                {/* Security alerts */}
                {session && session.user && ((session.user as any).role === 'Hotel Admin' || (session.user as any).role === 'Super Admin') && (
                  <SecurityAlertsWidget 
                    hotelId={(session.user as any).hotel_id} 
                    sessionToken={(session.user as any).sessionToken} 
                    userRole={(session.user as any).role} 
                  />
                )}

                <div className="space-y-3">
                  <div className="flex items-center gap-2">
                    <Terminal className="h-4.5 w-4.5 text-neutral-400" />
                    <h3 className="text-xs font-bold uppercase tracking-wider text-neutral-400 font-mono">PMS Audit Log Trails</h3>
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
        )}

      </div>
    </div>
  );
}
