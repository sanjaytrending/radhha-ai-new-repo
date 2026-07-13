'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import {
  Workflow, Loader2, RefreshCw, Activity, AlertTriangle, CheckCircle,
  TrendingUp, Clock, Radio, Bell, Gauge
} from 'lucide-react';
import StatusBadge from '@/components/ui/StatusBadge';

interface CrossTenantStats {
  totalWorkflows: number;
  totalJobs: number;
  totalEvents: number;
  totalNotifications: number;
  totalApprovals: number;
  totalSLA: number;
  totalIntegrations: number;
  activeHotels: number;
  queueDepth: number;
  dlqDepth: number;
  failedToday: number;
  circuitBreakersOpen: number;
}

export default function SuperAdminAutomationPage() {
  const router = useRouter();
  const [stats, setStats] = useState<CrossTenantStats | null>(null);
  const [loading, setLoading] = useState(true);

  const fetchData = async () => {
    try {
      const res = await fetch('/api/automation/stats?analytics=true');
      const json = await res.json();
      if (json.success) {
        const s = json.stats;
        setStats({
          totalWorkflows: s.workflows?.total ?? 0,
          totalJobs: s.scheduler?.active ?? 0,
          totalEvents: s.event_bus?.throughput_1h ?? 0,
          totalNotifications: s.notifications?.sent_24h ?? 0,
          totalApprovals: s.approvals?.pending ?? 0,
          totalSLA: s.sla?.active ?? 0,
          totalIntegrations: s.integrations?.active ?? 0,
          activeHotels: 0,
          queueDepth: s.workers?.queue_depth ?? 0,
          dlqDepth: s.event_bus?.dlq_depth ?? 0,
          failedToday: s.workflows?.failed ?? 0,
          circuitBreakersOpen: s.circuit_breaker?.open ?? 0,
        });
      }
    } catch (err) { console.error(err);
    } finally { setLoading(false); }
  };

  useEffect(() => { fetchData(); }, []);

  return (
    <div className="space-y-8 max-w-7xl mx-auto">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">Automation Platform</h2>
          <p className="text-sm text-neutral-500 dark:text-neutral-400">Cross-tenant automation monitoring</p>
        </div>
        <button onClick={fetchData} className="flex items-center gap-2 bg-neutral-950 dark:bg-white text-white dark:text-neutral-950 rounded-xl px-4 py-2 text-sm font-semibold hover:opacity-90">
          <RefreshCw className={`h-4 w-4`} /> Refresh
        </button>
      </div>

      {loading ? (
        <div className="flex h-[60vh] items-center justify-center"><Loader2 className="h-8 w-8 animate-spin text-neutral-400" /></div>
      ) : !stats ? (
        <div className="text-center py-12 text-neutral-400">No data available</div>
      ) : (
        <div className="space-y-8">
          <div className="grid grid-cols-2 lg:grid-cols-4 xl:grid-cols-6 gap-4">
            {[
              { label: 'Total Workflows', value: stats.totalWorkflows, icon: Activity, color: 'text-blue-500' },
              { label: 'Active Jobs', value: stats.totalJobs, icon: Clock, color: 'text-indigo-500' },
              { label: 'Event Throughput', value: `${stats.totalEvents}/h`, icon: Radio, color: 'text-orange-500' },
              { label: 'Notifications (24h)', value: stats.totalNotifications, icon: Bell, color: 'text-pink-500' },
              { label: 'Pending Approvals', value: stats.totalApprovals, icon: Gauge, color: 'text-amber-500' },
              { label: 'Active Integrations', value: stats.totalIntegrations, icon: TrendingUp, color: 'text-purple-500' },
            ].map((item, idx) => (
              <div key={idx} className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 shadow-xs">
                <div className="flex items-center justify-between mb-2">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-neutral-400">{item.label}</p>
                  <item.icon className={`h-4 w-4 ${item.color}`} />
                </div>
                <p className="text-2xl font-bold">{item.value}</p>
              </div>
            ))}
          </div>

          <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-6">
            <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl p-6 shadow-xs space-y-4">
              <h3 className="text-sm font-bold">System Status</h3>
              <div className="space-y-3">
                {[
                  { label: 'Failed Today', value: stats.failedToday, icon: AlertTriangle, color: stats.failedToday > 0 ? 'text-rose-600' : 'text-emerald-600', status: stats.failedToday > 0 ? 'warning' : 'ok' },
                  { label: 'DLQ Depth', value: stats.dlqDepth, icon: AlertTriangle, color: stats.dlqDepth > 0 ? 'text-rose-600' : 'text-emerald-600', status: stats.dlqDepth > 0 ? 'warning' : 'ok' },
                  { label: 'Queue Depth', value: stats.queueDepth, icon: Clock, color: stats.queueDepth > 50 ? 'text-amber-600' : 'text-emerald-600', status: stats.queueDepth > 50 ? 'warning' : 'ok' },
                  { label: 'Open Circuits', value: stats.circuitBreakersOpen, icon: AlertTriangle, color: stats.circuitBreakersOpen > 0 ? 'text-rose-600' : 'text-emerald-600', status: stats.circuitBreakersOpen > 0 ? 'critical' : 'ok' },
                ].map((item, idx) => (
                  <div key={idx} className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <item.icon className={`h-4 w-4 ${item.color}`} />
                      <span className="text-xs text-neutral-500">{item.label}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-bold">{item.value}</span>
                      <StatusBadge variant={item.status === 'critical' ? 'error' : item.status === 'warning' ? 'warning' : 'success'}>{item.status}</StatusBadge>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl p-6 shadow-xs space-y-4">
              <h3 className="text-sm font-bold">Quick Links</h3>
              <div className="space-y-2">
                {[
                  { label: 'Hotel Workflows', href: '/dashboard/automation/workflows', desc: 'View all hotel workflows' },
                  { label: 'Scheduler', href: '/dashboard/automation/scheduler', desc: 'Monitor scheduled jobs' },
                  { label: 'Event Bus', href: '/dashboard/automation/events', desc: 'Event subscriptions & DLQ' },
                  { label: 'Notification Rules', href: '/dashboard/automation/notifications', desc: 'Notification automation' },
                  { label: 'Approvals', href: '/dashboard/automation/approvals', desc: 'Pending approval requests' },
                  { label: 'SLA Dashboard', href: '/dashboard/automation/sla', desc: 'SLA tracking & breaches' },
                ].map((link, idx) => (
                  <button
                    key={idx}
                    onClick={() => router.push(link.href)}
                    className="flex w-full items-center justify-between p-2.5 rounded-xl hover:bg-neutral-50 dark:hover:bg-neutral-800 transition-colors"
                  >
                    <div className="text-left">
                      <p className="text-xs font-semibold">{link.label}</p>
                      <p className="text-[10px] text-neutral-400">{link.desc}</p>
                    </div>
                    <span className="text-neutral-300">&rarr;</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="lg:col-span-2 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl p-6 shadow-xs space-y-4">
              <h3 className="text-sm font-bold">Cross-Tenant Summary</h3>
              <div className="grid grid-cols-2 gap-4">
                {[
                  { label: 'SLA Active Tracking', value: stats.totalSLA },
                  { label: 'Circuit Breakers', value: stats.circuitBreakersOpen, warn: stats.circuitBreakersOpen > 0 },
                  { label: 'DLQ Items Pending', value: stats.dlqDepth, warn: stats.dlqDepth > 0 },
                  { label: 'Failed Workflows Today', value: stats.failedToday, warn: stats.failedToday > 0 },
                ].map((item, idx) => (
                  <div key={idx} className={`p-4 rounded-2xl border ${item.warn ? 'border-rose-200 dark:border-rose-900/30 bg-rose-50/50 dark:bg-rose-950/20' : 'border-neutral-100 dark:border-neutral-800 bg-neutral-50/50 dark:bg-neutral-900/50'}`}>
                    <p className="text-[10px] text-neutral-400 font-semibold">{item.label}</p>
                    <p className={`text-xl font-extrabold mt-1 ${item.warn ? 'text-rose-600 dark:text-rose-400' : 'text-neutral-900 dark:text-white'}`}>{item.value}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
