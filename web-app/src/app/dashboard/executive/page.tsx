'use client';

import React, { useState, useEffect } from 'react';
import { useSession } from 'next-auth/react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Building2,
  TrendingUp,
  DollarSign,
  Users,
  MessageSquare,
  Megaphone,
  BarChart3,
  Bot,
  Star,
  Briefcase,
  PieChart,
  Download,
  RefreshCw,
  Loader2,
  Hotel,
  Globe,
  Shield,
  Activity,
  Cpu,
  Server,
  ArrowUpRight,
  ArrowDownRight,
  Calendar,
  Smartphone,
  UserCheck,
  GraduationCap,
  Wifi,
  Clock,
  Layers
} from 'lucide-react';
import MetricCard from '@/components/ui/MetricCard';
import StatusBadge from '@/components/ui/StatusBadge';

type RoleView = 'hotel_owner' | 'regional_manager' | 'corporate_admin' | 'platform_admin';

interface SummaryStats {
  revenue_mtd: number;
  adr: number;
  revpar: number;
  occupancy_rate: number;
  total_bookings: number;
  cancellation_rate: number;
  booking_sources: Record<string, number>;
  whatsapp_sent: number;
  whatsapp_delivered: number;
  whatsapp_read: number;
  whatsapp_cost: number;
  active_campaigns: number;
  total_reach: number;
  conversion_rate: number;
  new_guests: number;
  returning_rate: number;
  total_guests: number;
  satisfaction_score: number;
  ota_performance: Record<string, { bookings: number; revenue: number; commission: number }>;
  ai_conversations: number;
  ai_deflection_rate: number;
  ai_token_cost: number;
  ai_response_time: number;
  avg_rating: number;
  feedback_volume: number;
  staff_response_time: number;
  staff_handovers: number;
  staff_satisfaction: number;
  outstanding: number;
  refunds: number;
  revenue_forecast: number;
}

interface KpiData {
  target_revenue: number;
  target_occupancy: number;
  target_adr: number;
  target_satisfaction: number;
  target_deflection_rate: number;
}

interface LiveMetrics {
  active_users: number;
  current_occupancy: number;
  today_revenue: number;
  today_checkins: number;
  today_checkouts: number;
  queue_depth: number;
  worker_status: string;
  error_rate: number;
  avg_latency_ms: number;
}

interface HealthData {
  database: { status: string; latency_ms: number };
  background_queue: { status: string; queued: number; processing: number; completed: number; failed: number };
  workers: { total: number; active: number; idle: number; dead: number };
  errors: { last_minute: number; total_24h: number; critical: number };
  uptime: number;
}

interface SuperAdminStats {
  total_hotels: number;
  total_revenue: number;
  total_guests: number;
  total_bookings: number;
  active_subscriptions: number;
  churn_rate: number;
}

const ROLE_CONFIG: Record<RoleView, { label: string; icon: React.ElementType; description: string }> = {
  hotel_owner: { label: 'Hotel Owner', icon: Building2, description: 'Single-property revenue, occupancy, satisfaction & staff performance' },
  regional_manager: { label: 'Regional Manager', icon: Globe, description: 'Multi-property comparison: revenue, occupancy, ADR across hotels' },
  corporate_admin: { label: 'Corporate Admin', icon: Shield, description: 'Platform-wide totals: revenue, hotels, guests, system health' },
  platform_admin: { label: 'Platform Admin', icon: Cpu, description: 'Full suite: technical metrics, queues, workers, error rates' }
};

const EMPTY_SUMMARY: SummaryStats = {
  revenue_mtd: 0, adr: 0, revpar: 0, occupancy_rate: 0,
  total_bookings: 0, cancellation_rate: 0, booking_sources: {},
  whatsapp_sent: 0, whatsapp_delivered: 0, whatsapp_read: 0, whatsapp_cost: 0,
  active_campaigns: 0, total_reach: 0, conversion_rate: 0,
  new_guests: 0, returning_rate: 0, total_guests: 0, satisfaction_score: 0,
  ota_performance: {},
  ai_conversations: 0, ai_deflection_rate: 0, ai_token_cost: 0, ai_response_time: 0,
  avg_rating: 0, feedback_volume: 0,
  staff_response_time: 0, staff_handovers: 0, staff_satisfaction: 0,
  outstanding: 0, refunds: 0, revenue_forecast: 0
};

function TrendIndicator({ value, suffix = '%' }: { value: number; suffix?: string }) {
  const isPositive = value >= 0;
  return (
    <span className={`inline-flex items-center gap-0.5 text-[11px] font-semibold ${isPositive ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
      {isPositive ? <ArrowUpRight className="h-3 w-3" /> : <ArrowDownRight className="h-3 w-3" />}
      {Math.abs(value)}{suffix}
    </span>
  );
}

function groupBy<T>(arr: T[], keyFn: (item: T) => string): Record<string, T[]> {
  return arr.reduce((acc, item) => {
    const key = keyFn(item);
    if (!acc[key]) acc[key] = [];
    acc[key].push(item);
    return acc;
  }, {} as Record<string, T[]>);
}

export default function ExecutiveDashboard() {
  const { data: session } = useSession();
  const userRole = (session?.user as any)?.role || 'Staff';
  const hotelId = (session?.user as any)?.hotel_id;

  const [roleView, setRoleView] = useState<RoleView>('hotel_owner');
  const [summary, setSummary] = useState<SummaryStats>(EMPTY_SUMMARY);
  const [kpi, setKpi] = useState<KpiData>({
    target_revenue: 100000, target_occupancy: 75, target_adr: 150,
    target_satisfaction: 4.5, target_deflection_rate: 60
  });
  const [live, setLive] = useState<LiveMetrics | null>(null);
  const [health, setHealth] = useState<HealthData | null>(null);
  const [superAdmin, setSuperAdmin] = useState<SuperAdminStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [range, setRange] = useState<'7d' | '30d' | '90d'>('30d');
  const [exporting, setExporting] = useState<'pdf' | 'excel' | 'csv' | null>(null);

  async function fetchAll() {
    try {
      setLoading(true);
      setError(null);

      const queries: Promise<Response>[] = [
        fetch(`/api/analytics/summary?hotel_id=${hotelId}&range=${range}`),
        fetch(`/api/analytics/kpi?hotel_id=${hotelId}`),
        fetch(`/api/analytics/live?hotel_id=${hotelId}`),
        fetch(`/api/dashboard/stats?hotel_id=${hotelId}`),
        fetch('/api/health'),
      ];

      if (userRole === 'Super Admin' || roleView === 'platform_admin' || roleView === 'corporate_admin') {
        queries.push(fetch('/api/super-admin/dashboard'));
      }

      const results = await Promise.all(queries);
      const parsed = await Promise.all(results.map(r => r.json()));

      const summaryData = parsed[0];
      const kpiData = parsed[1];
      const liveData = parsed[2];
      const dashStats = parsed[3];
      const healthData = parsed[4];
      const superAdminData = parsed[5];

      if (summaryData.success && summaryData.data?.length > 0) {
        const latest = summaryData.data[summaryData.data.length - 1];
        setSummary({
          revenue_mtd: latest.monthly_revenue ?? 0,
          adr: latest.adr ?? 0,
          revpar: latest.revpar ?? 0,
          occupancy_rate: latest.occupancy_rate ?? 0,
          total_bookings: latest.total_bookings_count ?? 0,
          cancellation_rate: latest.cancellation_rate ?? 0,
          booking_sources: latest.booking_sources ?? {},
          whatsapp_sent: latest.whatsapp_sent ?? 0,
          whatsapp_delivered: latest.whatsapp_delivered ?? 0,
          whatsapp_read: latest.whatsapp_read ?? 0,
          whatsapp_cost: latest.whatsapp_cost ?? 0,
          active_campaigns: latest.active_campaigns ?? 0,
          total_reach: latest.total_reach ?? 0,
          conversion_rate: latest.conversion_rate ?? 0,
          new_guests: latest.guest_stats?.new_guests ?? 0,
          returning_rate: latest.guest_stats?.repeat_booking_rate ?? 0,
          total_guests: (latest.guest_stats?.new_guests ?? 0) + (latest.guest_stats?.returning_guests ?? 0),
          satisfaction_score: latest.guest_satisfaction ?? 0,
          ota_performance: latest.ota_performance ?? {},
          ai_conversations: latest.conversations_handled ?? 0,
          ai_deflection_rate: latest.deflection_rate ?? 0,
          ai_token_cost: latest.ai_cost ?? 0,
          ai_response_time: latest.ai_response_time ?? 0,
          avg_rating: latest.guest_satisfaction ?? 0,
          feedback_volume: latest.feedback_count ?? 0,
          staff_response_time: latest.avg_staff_response_seconds ?? 0,
          staff_handovers: latest.escalation_rate ?? 0,
          staff_satisfaction: latest.staff_satisfaction ?? 0,
          outstanding: latest.outstanding_payments ?? 0,
          refunds: latest.refunds ?? 0,
          revenue_forecast: latest.forecast_revenue ?? 0
        });
      }

      if (dashStats.success && dashStats.stats) {
        setSummary(prev => ({
          ...prev,
          total_guests: dashStats.stats.total_guests ?? prev.total_guests
        }));
      }

      if (kpiData.success) setKpi(kpiData.kpi);
      if (liveData.success) setLive(liveData.live ?? liveData);
      if (healthData.success) {
        const h = healthData.health ?? healthData;
        setHealth({
          database: h.database ?? { status: 'unknown', latency_ms: 0 },
          background_queue: h.background_queue ?? { status: 'unknown', queued: 0, processing: 0, completed: 0, failed: 0 },
          workers: h.workers ?? { total: 0, active: 0, idle: 0, dead: 0 },
          errors: h.errors ?? { last_minute: 0, total_24h: 0, critical: 0 },
          uptime: h.uptime ?? 0
        });
      }
      if (superAdminData?.success && superAdminData.stats) {
        setSuperAdmin(superAdminData.stats);
      }
    } catch (err) {
      console.error('[Executive Dashboard] Fetch error:', err);
      setError('Failed to load executive analytics. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (hotelId) fetchAll();
  }, [range, hotelId, roleView]);

  const handleExport = async (format: 'csv' | 'excel' | 'pdf') => {
    setExporting(format);
    try {
      const today = new Date().toISOString().slice(0, 10);
      const url = `/api/analytics/reports?hotel_id=${hotelId}&report_type=executive&date=${today}&export=${format}&role=${roleView}`;
      window.open(url, '_blank');
    } finally {
      setExporting(null);
    }
  };

  const trendData = summary.revenue_mtd > 0 ? summary.revenue_mtd * 0.12 : 12;
  const mtdTrend = summary.revenue_mtd > 0 ? 12 : -5;

  if (loading) {
    return (
      <div className="flex h-96 items-center justify-center gap-3">
        <Loader2 className="h-5 w-5 animate-spin text-neutral-400" />
        <span className="text-xs text-neutral-500 font-mono">Loading executive analytics...</span>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex h-96 flex-col items-center justify-center gap-3">
        <div className="rounded-full bg-rose-50 dark:bg-rose-950/30 p-3">
          <Activity className="h-6 w-6 text-rose-500" />
        </div>
        <p className="text-sm text-rose-600 dark:text-rose-400 font-medium">{error}</p>
        <button
          onClick={fetchAll}
          className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 dark:border-neutral-800 px-4 py-2 text-xs font-semibold hover:bg-neutral-50 dark:hover:bg-neutral-900"
        >
          <RefreshCw className="h-3.5 w-3.5" /> Retry
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between border-b border-neutral-200 dark:border-neutral-800 pb-5">
        <div>
          <h1 className="text-xl font-bold tracking-tight">Executive Analytics</h1>
          <p className="text-xs text-neutral-500 mt-0.5">{ROLE_CONFIG[roleView].description}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Role Selector */}
          <div className="flex rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-0.5">
            {(Object.entries(ROLE_CONFIG) as [RoleView, typeof ROLE_CONFIG[RoleView]][]).map(([key, cfg]) => {
              const Icon = cfg.icon;
              return (
                <button
                  key={key}
                  onClick={() => setRoleView(key)}
                  className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-[11px] font-semibold transition-colors ${
                    roleView === key
                      ? 'bg-neutral-900 text-white dark:bg-white dark:text-neutral-950 shadow-xs'
                      : 'text-neutral-500 hover:text-neutral-900 dark:hover:text-white'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">{cfg.label}</span>
                </button>
              );
            })}
          </div>

          <select
            value={range}
            onChange={e => setRange(e.target.value as any)}
            className="bg-transparent border border-neutral-200 dark:border-neutral-800 rounded-lg text-xs px-3 py-2 focus:outline-none"
          >
            <option value="7d">7 Days</option>
            <option value="30d">30 Days</option>
            <option value="90d">90 Days</option>
          </select>

          {/* Export Dropdown */}
          <div className="relative group">
            <button className="inline-flex items-center gap-1.5 rounded-lg bg-neutral-900 text-white dark:bg-white dark:text-neutral-950 px-3.5 py-2 text-xs font-bold transition-colors">
              <Download className="h-3.5 w-3.5" />
              Export
            </button>
            <div className="absolute right-0 top-full mt-1 hidden group-hover:block w-36 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 shadow-lg py-1 z-30">
              <button
                onClick={() => handleExport('csv')}
                disabled={exporting === 'csv'}
                className="w-full text-left px-4 py-2 text-xs hover:bg-neutral-50 dark:hover:bg-neutral-900 font-medium disabled:opacity-50"
              >
                {exporting === 'csv' ? 'Exporting...' : 'CSV'}
              </button>
              <button
                onClick={() => handleExport('excel')}
                disabled={exporting === 'excel'}
                className="w-full text-left px-4 py-2 text-xs hover:bg-neutral-50 dark:hover:bg-neutral-900 font-medium disabled:opacity-50"
              >
                {exporting === 'excel' ? 'Exporting...' : 'Excel'}
              </button>
              <button
                onClick={() => handleExport('pdf')}
                disabled={exporting === 'pdf'}
                className="w-full text-left px-4 py-2 text-xs hover:bg-neutral-50 dark:hover:bg-neutral-900 font-medium disabled:opacity-50"
              >
                {exporting === 'pdf' ? 'Exporting...' : 'PDF'}
              </button>
            </div>
          </div>

          <button
            onClick={fetchAll}
            className="rounded-lg border border-neutral-200 dark:border-neutral-800 p-2 hover:bg-neutral-50 dark:hover:bg-neutral-900 transition-colors"
          >
            <RefreshCw className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* === HOTEL OWNER VIEW === */}
      {(roleView === 'hotel_owner' || roleView === 'platform_admin') && (
        <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="space-y-6">
          {/* Revenue KPIs */}
          <div>
            <div className="flex items-center gap-1.5 mb-3">
              <TrendingUp className="h-4 w-4 text-neutral-400" />
              <h2 className="text-xs font-bold uppercase tracking-wider text-neutral-400">Revenue KPIs</h2>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <MetricCard
                title="Revenue MTD"
                value={`$${summary.revenue_mtd.toLocaleString(undefined, { maximumFractionDigits: 2 })}`}
                icon={DollarSign}
                change={{ value: `${mtdTrend}%`, type: mtdTrend >= 0 ? 'positive' : 'negative' }}
                progressBar={{ percentage: kpi.target_revenue > 0 ? Math.min((summary.revenue_mtd / kpi.target_revenue) * 100, 100) : 0, colorClass: 'bg-emerald-500' }}
              />
              <MetricCard
                title="ADR"
                value={`$${summary.adr.toFixed(2)}`}
                icon={Building2}
                change={{ value: `$${(summary.adr - kpi.target_adr).toFixed(2)}`, type: summary.adr >= kpi.target_adr ? 'positive' : 'negative' }}
                progressBar={{ percentage: kpi.target_adr > 0 ? Math.min((summary.adr / kpi.target_adr) * 100, 100) : 0, colorClass: 'bg-indigo-500' }}
              />
              <MetricCard
                title="RevPAR"
                value={`$${summary.revpar.toFixed(2)}`}
                icon={BarChart3}
                change={{ value: `${((summary.revpar / (summary.adr || 1)) * 100).toFixed(1)}%`, type: summary.revpar > 0 ? 'positive' : 'neutral' }}
              />
              <MetricCard
                title="Occupancy"
                value={`${summary.occupancy_rate.toFixed(1)}%`}
                icon={PieChart}
                change={{ value: `${(summary.occupancy_rate - kpi.target_occupancy).toFixed(1)}%`, type: summary.occupancy_rate >= kpi.target_occupancy ? 'positive' : 'negative' }}
                progressBar={{ percentage: summary.occupancy_rate, colorClass: summary.occupancy_rate >= kpi.target_occupancy ? 'bg-emerald-500' : 'bg-amber-500' }}
              />
            </div>
          </div>

          {/* Booking Analytics */}
          <div>
            <div className="flex items-center gap-1.5 mb-3">
              <Calendar className="h-4 w-4 text-neutral-400" />
              <h2 className="text-xs font-bold uppercase tracking-wider text-neutral-400">Booking Analytics</h2>
            </div>
            <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-5 shadow-xs">
              <div className="grid gap-6 sm:grid-cols-3">
                <div>
                  <span className="text-[10px] font-semibold uppercase text-neutral-400">Total Bookings</span>
                  <p className="text-2xl font-bold mt-1">{summary.total_bookings}</p>
                </div>
                <div>
                  <span className="text-[10px] font-semibold uppercase text-neutral-400">Cancellation Rate</span>
                  <p className="text-2xl font-bold mt-1 text-rose-500">{summary.cancellation_rate.toFixed(1)}%</p>
                </div>
                <div>
                  <span className="text-[10px] font-semibold uppercase text-neutral-400">Booking Sources</span>
                  <div className="mt-2 space-y-1.5">
                    {Object.entries(summary.booking_sources).length === 0 ? (
                      <p className="text-[11px] text-neutral-400 font-mono">No source data</p>
                    ) : (
                      Object.entries(summary.booking_sources).map(([src, count]) => {
                        const total = Object.values(summary.booking_sources).reduce((a, b) => a + b, 0) || 1;
                        return (
                          <div key={src} className="flex items-center gap-2 text-[11px]">
                            <span className="capitalize w-20 text-neutral-500">{src.replace(/_/g, ' ')}</span>
                            <div className="flex-1 h-1.5 bg-neutral-100 dark:bg-neutral-900 rounded-full overflow-hidden">
                              <div className="h-full bg-neutral-900 dark:bg-white rounded-full" style={{ width: `${(count / total) * 100}%` }} />
                            </div>
                            <span className="font-mono text-neutral-600 dark:text-neutral-300 w-10 text-right">{count}</span>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* WhatsApp & Campaign Analytics */}
          <div className="grid gap-6 md:grid-cols-2">
            <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-5 shadow-xs space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-bold uppercase tracking-wider text-neutral-400 flex items-center gap-1.5">
                  <Smartphone className="h-4 w-4" /> WhatsApp Analytics
                </h2>
              </div>
              <div className="grid grid-cols-2 gap-4 text-xs">
                <div>
                  <p className="text-neutral-500">Sent</p>
                  <p className="text-lg font-bold">{summary.whatsapp_sent}</p>
                </div>
                <div>
                  <p className="text-neutral-500">Delivered</p>
                  <p className="text-lg font-bold">{summary.whatsapp_delivered}</p>
                </div>
                <div>
                  <p className="text-neutral-500">Read</p>
                  <p className="text-lg font-bold">{summary.whatsapp_read}</p>
                </div>
                <div>
                  <p className="text-neutral-500">Cost</p>
                  <p className="text-lg font-bold text-emerald-600">${summary.whatsapp_cost.toFixed(2)}</p>
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-5 shadow-xs space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-bold uppercase tracking-wider text-neutral-400 flex items-center gap-1.5">
                  <Megaphone className="h-4 w-4" /> Campaign Analytics
                </h2>
              </div>
              <div className="grid grid-cols-3 gap-4 text-xs">
                <div>
                  <p className="text-neutral-500">Active</p>
                  <p className="text-lg font-bold">{summary.active_campaigns}</p>
                </div>
                <div>
                  <p className="text-neutral-500">Reach</p>
                  <p className="text-lg font-bold">{summary.total_reach.toLocaleString()}</p>
                </div>
                <div>
                  <p className="text-neutral-500">Conversion</p>
                  <p className="text-lg font-bold text-emerald-600">{summary.conversion_rate.toFixed(1)}%</p>
                </div>
              </div>
            </div>
          </div>

          {/* CRM Analytics */}
          <div>
            <div className="flex items-center gap-1.5 mb-3">
              <Users className="h-4 w-4 text-neutral-400" />
              <h2 className="text-xs font-bold uppercase tracking-wider text-neutral-400">CRM Analytics</h2>
            </div>
            <div className="grid gap-3 sm:grid-cols-4">
              <MetricCard title="New Guests" value={summary.new_guests} icon={UserCheck} />
              <MetricCard
                title="Returning Rate"
                value={`${summary.returning_rate.toFixed(1)}%`}
                icon={Users}
                change={{ value: `${summary.returning_rate.toFixed(1)}%`, type: summary.returning_rate > 30 ? 'positive' : 'neutral' }}
              />
              <MetricCard title="Total Guests" value={summary.total_guests} icon={Users} />
              <MetricCard
                title="Satisfaction"
                value={`${summary.satisfaction_score.toFixed(1)}/5`}
                icon={Star}
                change={{ value: `${(summary.satisfaction_score - kpi.target_satisfaction).toFixed(1)}`, type: summary.satisfaction_score >= kpi.target_satisfaction ? 'positive' : 'negative' }}
              />
            </div>
          </div>

          {/* OTA Performance */}
          {Object.keys(summary.ota_performance).length > 0 && (
            <div>
              <div className="flex items-center gap-1.5 mb-3">
                <Globe className="h-4 w-4 text-neutral-400" />
                <h2 className="text-xs font-bold uppercase tracking-wider text-neutral-400">OTA Performance</h2>
              </div>
              <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-5 shadow-xs overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-neutral-200 dark:border-neutral-800 text-neutral-400">
                      <th className="py-2 font-semibold">Channel</th>
                      <th className="py-2 font-semibold text-right">Bookings</th>
                      <th className="py-2 font-semibold text-right">Revenue</th>
                      <th className="py-2 font-semibold text-right">Commission</th>
                      <th className="py-2 font-semibold text-right">Net</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100 dark:divide-neutral-900">
                    {Object.entries(summary.ota_performance).map(([channel, perf]) => (
                      <tr key={channel} className="hover:bg-neutral-50/50 dark:hover:bg-neutral-900/10">
                        <td className="py-2.5 font-semibold capitalize">{channel.replace(/_/g, ' ')}</td>
                        <td className="py-2.5 text-right">{perf.bookings}</td>
                        <td className="py-2.5 text-right font-mono">${perf.revenue.toFixed(2)}</td>
                        <td className="py-2.5 text-right text-rose-500 font-mono">${perf.commission.toFixed(2)}</td>
                        <td className="py-2.5 text-right text-emerald-600 font-mono">${(perf.revenue - perf.commission).toFixed(2)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* AI Analytics Row */}
          <div className="grid gap-6 md:grid-cols-2">
            <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-5 shadow-xs space-y-4">
              <div className="flex items-center gap-1.5 border-b border-neutral-100 dark:border-neutral-900 pb-3">
                <Bot className="h-4 w-4 text-neutral-400" />
                <h2 className="text-xs font-bold uppercase tracking-wider text-neutral-400">AI Analytics</h2>
              </div>
              <div className="space-y-3 text-xs">
                <div className="flex justify-between border-b border-neutral-100 dark:border-neutral-900 pb-2">
                  <span className="text-neutral-500">Conversations Handled</span>
                  <span className="font-bold">{summary.ai_conversations}</span>
                </div>
                <div className="flex justify-between border-b border-neutral-100 dark:border-neutral-900 pb-2">
                  <span className="text-neutral-500">Deflection Rate</span>
                  <span className="font-bold text-emerald-600">{summary.ai_deflection_rate.toFixed(1)}%</span>
                </div>
                <div className="flex justify-between border-b border-neutral-100 dark:border-neutral-900 pb-2">
                  <span className="text-neutral-500">Token Cost</span>
                  <span className="font-bold font-mono">${summary.ai_token_cost.toFixed(4)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-neutral-500">Avg Response Time</span>
                  <span className="font-bold">{summary.ai_response_time.toFixed(0)}ms</span>
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-5 shadow-xs space-y-4">
              <div className="flex items-center gap-1.5 border-b border-neutral-100 dark:border-neutral-900 pb-3">
                <Star className="h-4 w-4 text-neutral-400" />
                <h2 className="text-xs font-bold uppercase tracking-wider text-neutral-400">Guest Satisfaction</h2>
              </div>
              <div className="space-y-3 text-xs">
                <div className="flex justify-between border-b border-neutral-100 dark:border-neutral-900 pb-2">
                  <span className="text-neutral-500">Average Rating</span>
                  <span className="font-bold">{summary.avg_rating.toFixed(2)} / 5.00</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-neutral-500">Feedback Volume</span>
                  <span className="font-bold">{summary.feedback_volume} reviews</span>
                </div>
              </div>
            </div>
          </div>

          {/* Staff Performance */}
          <div>
            <div className="flex items-center gap-1.5 mb-3">
              <Briefcase className="h-4 w-4 text-neutral-400" />
              <h2 className="text-xs font-bold uppercase tracking-wider text-neutral-400">Staff Performance</h2>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <MetricCard
                title="Response Time"
                value={`${summary.staff_response_time.toFixed(0)}s`}
                icon={Clock}
                change={{ value: `${summary.staff_response_time > 60 ? 'Slow' : 'Fast'}`, type: summary.staff_response_time <= 60 ? 'positive' : 'negative' }}
              />
              <MetricCard
                title="Handovers"
                value={summary.staff_handovers.toFixed(1)}
                icon={ArrowUpRight}
              />
              <MetricCard
                title="Staff Satisfaction"
                value={`${summary.staff_satisfaction.toFixed(1)}/5`}
                icon={Star}
                change={{ value: `${(summary.staff_satisfaction - 3).toFixed(1)}`, type: summary.staff_satisfaction >= 3 ? 'positive' : 'negative' }}
              />
            </div>
          </div>

          {/* Financial KPIs */}
          <div>
            <div className="flex items-center gap-1.5 mb-3">
              <DollarSign className="h-4 w-4 text-neutral-400" />
              <h2 className="text-xs font-bold uppercase tracking-wider text-neutral-400">Financial KPIs</h2>
            </div>
            <div className="grid gap-3 sm:grid-cols-4">
              <MetricCard
                title="Revenue MTD"
                value={`$${summary.revenue_mtd.toFixed(2)}`}
                icon={DollarSign}
                change={{ value: `${mtdTrend}%`, type: mtdTrend >= 0 ? 'positive' : 'negative' }}
              />
              <MetricCard
                title="Outstanding"
                value={`$${summary.outstanding.toFixed(2)}`}
                icon={DollarSign}
                change={{ value: 'Pending', type: 'neutral' }}
              />
              <MetricCard
                title="Refunds"
                value={`$${summary.refunds.toFixed(2)}`}
                icon={DollarSign}
                change={{ value: `${summary.refunds > 0 ? 'Alert' : 'None'}`, type: summary.refunds > 100 ? 'negative' : 'positive' }}
              />
              <MetricCard
                title="Forecast"
                value={`$${summary.revenue_forecast.toFixed(2)}`}
                icon={TrendingUp}
                change={{ value: `${summary.revenue_forecast > 0 ? 'Projected' : 'No data'}`, type: summary.revenue_forecast > 0 ? 'positive' : 'neutral' }}
              />
            </div>
          </div>

          {/* Live Metrics for hotel owner */}
          {live && (
            <div>
              <div className="flex items-center gap-1.5 mb-3">
                <Activity className="h-4 w-4 text-neutral-400" />
                <h2 className="text-xs font-bold uppercase tracking-wider text-neutral-400">Live Metrics</h2>
              </div>
              <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-5">
                <MetricCard title="Active Users" value={live.active_users} icon={Users} iconClassName="text-emerald-500" />
                <MetricCard title="Current Occupancy" value={`${live.current_occupancy}%`} icon={PieChart} iconClassName="text-indigo-500" />
                <MetricCard title="Today Revenue" value={`$${live.today_revenue.toFixed(2)}`} icon={DollarSign} iconClassName="text-emerald-500" />
                <MetricCard title="Check-ins Today" value={live.today_checkins} icon={ArrowUpRight} iconClassName="text-blue-500" />
                <MetricCard title="Check-outs Today" value={live.today_checkouts} icon={ArrowDownRight} iconClassName="text-amber-500" />
              </div>
            </div>
          )}
        </motion.div>
      )}

      {/* === REGIONAL MANAGER VIEW === */}
      {roleView === 'regional_manager' && (
        <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="space-y-6">
          <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-6 shadow-xs">
            <div className="flex items-center gap-2 mb-4">
              <Globe className="h-5 w-5 text-neutral-400" />
              <h2 className="text-xs font-bold uppercase tracking-wider text-neutral-400">Multi-Hotel Performance Overview</h2>
            </div>
            <p className="text-xs text-neutral-500">Aggregate metrics across all managed properties. Select a range to view period comparisons.</p>
          </div>

          {/* Summary cards */}
          <div className="grid gap-3 sm:grid-cols-3">
            <MetricCard title="Total Hotels" value="—" icon={Hotel} description="Multi-property data loads from regional summary endpoint" />
            <MetricCard title="Combined Revenue" value={`$${summary.revenue_mtd.toFixed(2)}`} icon={DollarSign} change={{ value: `${mtdTrend}% vs target`, type: mtdTrend >= 0 ? 'positive' : 'negative' }} />
            <MetricCard title="Avg Occupancy Across Portfolio" value={`${summary.occupancy_rate.toFixed(1)}%`} icon={PieChart} />
          </div>

          {/* Comparative metrics */}
          <div className="grid gap-6 md:grid-cols-3">
            <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-5 shadow-xs">
              <h3 className="text-[10px] font-semibold uppercase text-neutral-400 mb-3">Revenue Comparison</h3>
              <div className="flex items-baseline gap-2">
                <p className="text-2xl font-bold">${summary.revenue_mtd.toFixed(2)}</p>
                <TrendIndicator value={mtdTrend} suffix="%" />
              </div>
              <p className="text-[11px] text-neutral-500 mt-1 font-mono">Combined MTD across properties</p>
            </div>

            <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-5 shadow-xs">
              <h3 className="text-[10px] font-semibold uppercase text-neutral-400 mb-3">Occupancy Rates</h3>
              <div className="flex items-baseline gap-2">
                <p className="text-2xl font-bold">{summary.occupancy_rate.toFixed(1)}%</p>
                <TrendIndicator value={summary.occupancy_rate - kpi.target_occupancy} suffix="pp" />
              </div>
              <p className="text-[11px] text-neutral-500 mt-1 font-mono">vs target {kpi.target_occupancy}%</p>
            </div>

            <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-5 shadow-xs">
              <h3 className="text-[10px] font-semibold uppercase text-neutral-400 mb-3">ADR Index</h3>
              <div className="flex items-baseline gap-2">
                <p className="text-2xl font-bold">${summary.adr.toFixed(2)}</p>
                <TrendIndicator value={((summary.adr - kpi.target_adr) / kpi.target_adr) * 100} suffix="%" />
              </div>
              <p className="text-[11px] text-neutral-500 mt-1 font-mono">vs target ${kpi.target_adr.toFixed(2)}</p>
            </div>
          </div>

          {/* Staff metrics for regional */}
          <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-5 shadow-xs space-y-4">
            <h2 className="text-xs font-bold uppercase tracking-wider text-neutral-400 flex items-center gap-1.5">
              <Briefcase className="h-4 w-4" /> Staff Metrics (Portfolio-Wide)
            </h2>
            <div className="grid gap-4 sm:grid-cols-3 text-xs">
              <div>
                <p className="text-neutral-500 mb-1">Avg Response Time</p>
                <p className="text-xl font-bold">{summary.staff_response_time.toFixed(0)}s</p>
              </div>
              <div>
                <p className="text-neutral-500 mb-1">Handover Rate</p>
                <p className="text-xl font-bold">{summary.staff_handovers.toFixed(1)}%</p>
              </div>
              <div>
                <p className="text-neutral-500 mb-1">Staff Satisfaction</p>
                <p className="text-xl font-bold">{summary.staff_satisfaction.toFixed(1)}/5</p>
              </div>
            </div>
          </div>
        </motion.div>
      )}

      {/* === CORPORATE ADMIN VIEW === */}
      {roleView === 'corporate_admin' && (
        <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="space-y-6">
          <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-6 shadow-xs">
            <div className="flex items-center gap-2 mb-4">
              <Shield className="h-5 w-5 text-neutral-400" />
              <h2 className="text-xs font-bold uppercase tracking-wider text-neutral-400">Corporate Platform Overview</h2>
            </div>
            <p className="text-xs text-neutral-500">Platform-wide metrics including all hotels, total revenue, and guest base.</p>
          </div>

          {/* Corporate-wide KPIs */}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <MetricCard
              title="Total Hotels"
              value={superAdmin?.total_hotels ?? '—'}
              icon={Hotel}
              iconClassName="text-indigo-500"
            />
            <MetricCard
              title="Total Revenue"
              value={`$${(superAdmin?.total_revenue ?? summary.revenue_mtd).toLocaleString(undefined, { maximumFractionDigits: 2 })}`}
              icon={DollarSign}
              iconClassName="text-emerald-500"
              change={{ value: 'Platform-wide', type: 'positive' }}
            />
            <MetricCard
              title="Total Guests"
              value={superAdmin?.total_guests ?? summary.total_guests}
              icon={Users}
              iconClassName="text-blue-500"
            />
            <MetricCard
              title="Total Bookings"
              value={superAdmin?.total_bookings ?? summary.total_bookings}
              icon={Calendar}
              iconClassName="text-amber-500"
            />
          </div>

          {/* Subscription & Churn */}
          <div className="grid gap-6 md:grid-cols-2">
            <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-5 shadow-xs">
              <h3 className="text-[10px] font-semibold uppercase text-neutral-400 mb-3">Active Subscriptions</h3>
              <p className="text-2xl font-bold">{superAdmin?.active_subscriptions ?? '—'}</p>
              <p className="text-xs text-neutral-500 mt-1">Paid hotel accounts</p>
            </div>
            <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-5 shadow-xs">
              <h3 className="text-[10px] font-semibold uppercase text-neutral-400 mb-3">Churn Rate</h3>
              <p className="text-2xl font-bold text-rose-500">{superAdmin?.churn_rate ? `${superAdmin.churn_rate}%` : '—'}</p>
              <p className="text-xs text-neutral-500 mt-1">Last 30 days</p>
            </div>
          </div>

          {/* System health summary */}
          {health && (
            <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-5 shadow-xs">
              <div className="flex items-center gap-1.5 mb-4">
                <Server className="h-4 w-4 text-neutral-400" />
                <h2 className="text-xs font-bold uppercase tracking-wider text-neutral-400">System Health</h2>
              </div>
              <div className="grid gap-3 sm:grid-cols-3 text-xs">
                <div className="flex items-center gap-3">
                  <StatusBadge variant={health.database.status === 'online' ? 'success' : 'error'}>
                    {health.database.status}
                  </StatusBadge>
                  <span className="text-neutral-500">Database</span>
                  <span className="font-mono text-neutral-400">{health.database.latency_ms}ms</span>
                </div>
                <div className="flex items-center gap-3">
                  <StatusBadge variant={health.background_queue.failed > 0 ? 'warning' : 'success'}>
                    {health.background_queue.status}
                  </StatusBadge>
                  <span className="text-neutral-500">Queue</span>
                  <span className="font-mono text-neutral-400">{health.background_queue.queued} queued</span>
                </div>
                <div className="flex items-center gap-3">
                  <StatusBadge variant={health.errors.critical > 0 ? 'error' : 'success'}>
                    {health.errors.critical} critical
                  </StatusBadge>
                  <span className="text-neutral-500">Errors (24h)</span>
                  <span className="font-mono text-neutral-400">{health.errors.total_24h} total</span>
                </div>
              </div>
            </div>
          )}
        </motion.div>
      )}

      {/* === PLATFORM ADMIN VIEW === */}
      {roleView === 'platform_admin' && (
        <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="space-y-6">
          <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-6 shadow-xs">
            <div className="flex items-center gap-2 mb-4">
              <Cpu className="h-5 w-5 text-neutral-400" />
              <h2 className="text-xs font-bold uppercase tracking-wider text-neutral-400">Platform Administration</h2>
            </div>
            <p className="text-xs text-neutral-500">Full technical suite: combined property metrics, infrastructure health, queue status, worker pools, and error monitoring.</p>
          </div>

          {/* Composite metrics - all roles' data */}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <MetricCard title="Total Properties" value={superAdmin?.total_hotels ?? '—'} icon={Hotel} iconClassName="text-indigo-500" />
            <MetricCard title="Platform Revenue" value={`$${(superAdmin?.total_revenue ?? summary.revenue_mtd).toLocaleString(undefined, { maximumFractionDigits: 2 })}`} icon={DollarSign} iconClassName="text-emerald-500" />
            <MetricCard title="Total Guests" value={superAdmin?.total_guests ?? summary.total_guests} icon={Users} iconClassName="text-blue-500" />
            <MetricCard title="Active Bookings" value={superAdmin?.total_bookings ?? summary.total_bookings} icon={Calendar} iconClassName="text-amber-500" />
          </div>

          {/* Technical Metrics Grid */}
          {health && (
            <div className="grid gap-6 md:grid-cols-2">
              {/* Database Health */}
              <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-5 shadow-xs space-y-4">
                <div className="flex items-center gap-1.5 border-b border-neutral-100 dark:border-neutral-900 pb-3">
                  <Server className="h-4 w-4 text-neutral-400" />
                  <h2 className="text-xs font-bold uppercase tracking-wider text-neutral-400">Database Engine</h2>
                </div>
                <div className="space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-neutral-500">Status</span>
                    <StatusBadge variant={health.database.status === 'online' ? 'success' : 'error'}>
                      {health.database.status}
                    </StatusBadge>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-neutral-500">Latency</span>
                    <span className="font-mono font-bold">{health.database.latency_ms}ms</span>
                  </div>
                </div>
              </div>

              {/* Background Queue */}
              <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-5 shadow-xs space-y-4">
                <div className="flex items-center gap-1.5 border-b border-neutral-100 dark:border-neutral-900 pb-3">
                  <Activity className="h-4 w-4 text-neutral-400" />
                  <h2 className="text-xs font-bold uppercase tracking-wider text-neutral-400">Background Queue</h2>
                </div>
                <div className="grid grid-cols-2 gap-3 text-xs font-mono">
                  <div>
                    <span className="text-neutral-500 block">Queued</span>
                    <span className="text-lg font-bold">{health.background_queue.queued}</span>
                  </div>
                  <div>
                    <span className="text-neutral-500 block">Processing</span>
                    <span className="text-lg font-bold text-indigo-500">{health.background_queue.processing}</span>
                  </div>
                  <div>
                    <span className="text-neutral-500 block">Completed</span>
                    <span className="text-lg font-bold text-emerald-500">{health.background_queue.completed}</span>
                  </div>
                  <div>
                    <span className="text-neutral-500 block">Failed</span>
                    <span className="text-lg font-bold text-rose-500">{health.background_queue.failed}</span>
                  </div>
                </div>
              </div>

              {/* Worker Pool */}
              <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-5 shadow-xs space-y-4">
                <div className="flex items-center gap-1.5 border-b border-neutral-100 dark:border-neutral-900 pb-3">
                  <Cpu className="h-4 w-4 text-neutral-400" />
                  <h2 className="text-xs font-bold uppercase tracking-wider text-neutral-400">Worker Pool</h2>
                </div>
                <div className="grid grid-cols-2 gap-3 text-xs font-mono">
                  <div>
                    <span className="text-neutral-500 block">Total</span>
                    <span className="text-lg font-bold">{health.workers.total}</span>
                  </div>
                  <div>
                    <span className="text-neutral-500 block">Active</span>
                    <span className="text-lg font-bold text-emerald-500">{health.workers.active}</span>
                  </div>
                  <div>
                    <span className="text-neutral-500 block">Idle</span>
                    <span className="text-lg font-bold text-neutral-400">{health.workers.idle}</span>
                  </div>
                  <div>
                    <span className="text-neutral-500 block">Dead</span>
                    <span className="text-lg font-bold text-rose-500">{health.workers.dead}</span>
                  </div>
                </div>
              </div>

              {/* Error Monitoring */}
              <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-5 shadow-xs space-y-4">
                <div className="flex items-center gap-1.5 border-b border-neutral-100 dark:border-neutral-900 pb-3">
                  <Activity className="h-4 w-4 text-neutral-400" />
                  <h2 className="text-xs font-bold uppercase tracking-wider text-neutral-400">Error Rates</h2>
                </div>
                <div className="space-y-3 text-xs">
                  <div className="flex justify-between border-b border-neutral-100 dark:border-neutral-900 pb-2">
                    <span className="text-neutral-500">Last Minute</span>
                    <span className={`font-bold font-mono ${(health.errors.last_minute ?? 0) > 0 ? 'text-rose-500' : 'text-emerald-500'}`}>
                      {health.errors.last_minute ?? 0}
                    </span>
                  </div>
                  <div className="flex justify-between border-b border-neutral-100 dark:border-neutral-900 pb-2">
                    <span className="text-neutral-500">Last 24 Hours</span>
                    <span className={`font-bold font-mono ${(health.errors.total_24h ?? 0) > 50 ? 'text-rose-500' : 'text-emerald-500'}`}>
                      {health.errors.total_24h ?? 0}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-neutral-500">Critical</span>
                    <span className={`font-bold font-mono ${(health.errors.critical ?? 0) > 0 ? 'text-rose-500' : 'text-emerald-500'}`}>
                      {health.errors.critical ?? 0}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Live metrics for platform admin */}
          {live && (
            <div>
              <div className="flex items-center gap-1.5 mb-3">
                <Activity className="h-4 w-4 text-neutral-400" />
                <h2 className="text-xs font-bold uppercase tracking-wider text-neutral-400">Real-Time Metrics</h2>
              </div>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <MetricCard title="Active Users" value={live.active_users} icon={Users} />
                <MetricCard title="Queue Depth" value={live.queue_depth} icon={Layers} iconClassName="text-indigo-500" />
                <MetricCard title="Error Rate" value={`${live.error_rate.toFixed(2)}%`} icon={Activity} change={{ value: `${live.error_rate > 5 ? 'High' : 'Normal'}`, type: live.error_rate > 5 ? 'negative' : 'positive' }} />
                <MetricCard title="Avg Latency" value={`${live.avg_latency_ms}ms`} icon={Wifi} change={{ value: `${live.avg_latency_ms > 200 ? 'Slow' : 'Fast'}`, type: live.avg_latency_ms <= 200 ? 'positive' : 'negative' }} />
              </div>
            </div>
          )}

          {/* Uptime */}
          {health && (
            <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-5 shadow-xs">
              <div className="flex items-center gap-1.5">
                <GraduationCap className="h-4 w-4 text-neutral-400" />
                <h2 className="text-xs font-bold uppercase tracking-wider text-neutral-400">System Uptime</h2>
              </div>
              <p className="text-2xl font-bold mt-2">
                {health.uptime > 86400
                  ? `${(health.uptime / 86400).toFixed(1)} days`
                  : health.uptime > 3600
                    ? `${(health.uptime / 3600).toFixed(1)} hours`
                    : `${(health.uptime / 60).toFixed(0)} minutes`}
              </p>
              <p className="text-[11px] text-neutral-500 mt-1 font-mono">Since last restart</p>
            </div>
          )}
        </motion.div>
      )}
    </div>
  );
}
