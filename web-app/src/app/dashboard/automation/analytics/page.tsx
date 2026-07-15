'use client';

import React, { useState, useEffect } from 'react';
import { useSession } from 'next-auth/react';
import { BarChart3, Loader2, RefreshCw, TrendingUp, Activity, CheckCircle, AlertTriangle, Clock } from 'lucide-react';
import StatusBadge from '@/components/ui/StatusBadge';

interface AutomationAnalytics {
  workflows: { total: number; active: number; completed_today: number; failed_today: number; avg_runtime_ms: number; success_rate: number };
  scheduler: { active: number; executed_today: number; missed_today: number; failed_today: number };
  events: { total_1h: number; total_24h: number; failed_1h: number; dlq_depth: number; subscriptions: number };
  notifications: { sent_24h: number; delivered_24h: number; failed_24h: number; open_rate: number; click_rate: number };
  approvals: { pending: number; approved_24h: number; rejected_24h: number };
  sla: { active_tracking: number; breached: number; compliance_rate: number };
  integrations: { active_endpoints: number; calls_24h: number; success_rate_24h: number; avg_latency_ms: number };
  circuit_breakers: { open: number; closed: number; half_open: number };
}

function MetricCard({ label, value, sub, icon: Icon, color }: any) {
  return (
    <div className="p-5 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 shadow-sm">
      <div className="flex items-center justify-between mb-3">
        <span className="text-[10px] font-bold text-neutral-400 uppercase tracking-wider">{label}</span>
        <Icon className={`h-5 w-5 ${color}`} />
      </div>
      <p className="text-2xl font-bold">{value ?? '-'}</p>
      {sub && <p className="text-[10px] text-neutral-500 mt-1">{sub}</p>}
    </div>
  );
}

export default function AutomationAnalyticsPage() {
  const { data: session } = useSession();
  const [data, setData] = useState<AutomationAnalytics | null>(null);
  const [loading, setLoading] = useState(true);
  const hotelId = (session?.user as any)?.hotel_id;

  const fetchData = async () => {
    if (!hotelId) return;
    try {
      const res = await fetch(`/api/automation/stats?hotel_id=${hotelId}`);
      const json = await res.json();
      if (json.success) setData(json.analytics || json.stats);
    } catch (err) { console.error(err);
    } finally { setLoading(false); }
  };

  useEffect(() => { fetchData(); }, [hotelId]);

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight">Automation Analytics</h1>
          <p className="text-xs text-neutral-500 mt-1">Performance metrics, success rates, and trend analysis</p>
        </div>
        <button onClick={fetchData} className="rounded-xl p-2.5 border border-neutral-200 dark:border-neutral-800 hover:bg-neutral-50 dark:hover:bg-neutral-900"><RefreshCw className="h-4 w-4" /></button>
      </div>

      {loading ? <div className="flex h-64 items-center justify-center"><Loader2 className="h-6 w-6 animate-spin text-neutral-400" /></div> : !data ? (
        <div className="flex flex-col items-center justify-center h-64 text-neutral-400 space-y-2">
          <BarChart3 className="h-12 w-12" />
          <p className="text-sm">No analytics data available</p>
        </div>
      ) : (
        <div className="space-y-8">
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-neutral-400 mb-4">Workflow Performance</h3>
            <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-4">
              <MetricCard label="Total Workflows" value={data.workflows.total} sub={`${data.workflows.active} active`} icon={Activity} color="text-blue-500" />
              <MetricCard label="Completed Today" value={data.workflows.completed_today} icon={CheckCircle} color="text-emerald-500" />
              <MetricCard label="Failed Today" value={data.workflows.failed_today} icon={AlertTriangle} color="text-rose-500" />
              <MetricCard label="Avg Runtime" value={data.workflows.avg_runtime_ms ? `${data.workflows.avg_runtime_ms}ms` : '-'} icon={Clock} color="text-neutral-400" />
            </div>
            <div className="mt-2">
              <div className="flex items-center gap-2 text-xs">
                <span className="text-neutral-400">Success Rate:</span>
                <span className={`font-bold ${data.workflows.success_rate >= 95 ? 'text-emerald-600' : data.workflows.success_rate >= 80 ? 'text-amber-600' : 'text-rose-600'}`}>{data.workflows.success_rate}%</span>
              </div>
            </div>
          </div>

          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-neutral-400 mb-4">Scheduler & Events</h3>
            <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-4">
              <MetricCard label="Active Jobs" value={data.scheduler.active} icon={Activity} color="text-indigo-500" />
              <MetricCard label="Executed Today" value={data.scheduler.executed_today} icon={CheckCircle} color="text-emerald-500" />
              <MetricCard label="Event Throughput" value={`${data.events.total_1h}/h`} icon={TrendingUp} color="text-orange-500" />
              <MetricCard label="DLQ Depth" value={data.events.dlq_depth} icon={AlertTriangle} color={data.events.dlq_depth > 0 ? 'text-rose-500' : 'text-neutral-400'} />
            </div>
          </div>

          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-neutral-400 mb-4">Notifications & Approvals</h3>
            <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-4">
              <MetricCard label="Sent (24h)" value={data.notifications.sent_24h} icon={Activity} color="text-blue-500" />
              <MetricCard label="Delivered (24h)" value={data.notifications.delivered_24h} icon={CheckCircle} color="text-emerald-500" />
              <MetricCard label="Pending Approvals" value={data.approvals.pending} icon={Clock} color={data.approvals.pending > 0 ? 'text-amber-500' : 'text-neutral-400'} />
              <MetricCard label="Approved Today" value={data.approvals.approved_24h} icon={CheckCircle} color="text-emerald-500" />
            </div>
            <div className="mt-4 grid md:grid-cols-3 gap-4">
              <MetricCard label="SLA Active" value={data.sla.active_tracking} icon={Activity} color="text-blue-500" />
              <MetricCard label="SLA Breached" value={data.sla.breached} icon={AlertTriangle} color={data.sla.breached > 0 ? 'text-rose-500' : 'text-emerald-500'} />
              <MetricCard label="SLA Compliance" value={`${data.sla.compliance_rate}%`} icon={CheckCircle} color={data.sla.compliance_rate >= 95 ? 'text-emerald-500' : data.sla.compliance_rate >= 80 ? 'text-amber-500' : 'text-rose-500'} />
            </div>
          </div>

          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-neutral-400 mb-4">Integrations & Resilience</h3>
            <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-4">
              <MetricCard label="Active Endpoints" value={data.integrations.active_endpoints} icon={Activity} color="text-purple-500" />
              <MetricCard label="API Calls (24h)" value={data.integrations.calls_24h} icon={TrendingUp} color="text-blue-500" />
              <MetricCard label="Avg Latency" value={data.integrations.avg_latency_ms ? `${data.integrations.avg_latency_ms}ms` : '-'} icon={Clock} color="text-neutral-400" />
              <MetricCard label="Open Circuits" value={data.circuit_breakers.open} icon={AlertTriangle} color={data.circuit_breakers.open > 0 ? 'text-rose-500' : 'text-emerald-500'} />
            </div>
            <div className="mt-2 flex items-center gap-4 text-xs">
              <span className="text-neutral-400">Integration Success: <strong className={data.integrations.success_rate_24h >= 95 ? 'text-emerald-600' : 'text-amber-600'}>{data.integrations.success_rate_24h}%</strong></span>
              <span className="text-neutral-400">Notification Open Rate: <strong className="text-emerald-600">{data.notifications.open_rate}%</strong></span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
