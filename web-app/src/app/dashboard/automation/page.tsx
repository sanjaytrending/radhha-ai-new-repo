'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useSession } from 'next-auth/react';
import {
  Workflow, Calendar, Radio, Bell, CheckCircle2, Gauge,
  Puzzle, Activity, Settings, Loader2, Play, AlertTriangle,
  CheckCircle, XCircle, Clock, TrendingUp, Zap, Shield,
  RefreshCw, ArrowUpRight
} from 'lucide-react';
import MetricCard from '@/components/ui/MetricCard';

interface AutomationSummary {
  workflows: { total: number; active: number; failed: number; running: number };
  scheduler: { active: number; pending: number; executedToday: number };
  events: { throughput1h: number; dlqDepth: number; subscriptions: number };
  notifications: { sent24h: number; failed24h: number; rules: number };
  approvals: { pending: number; approved24h: number };
  sla: { active: number; breached: number; complianceRate: number };
  integrations: { active: number; calls24h: number; successRate: number };
  circuitBreakers: { open: number; closed: number };
}

export default function AutomationDashboard() {
  const router = useRouter();
  const { data: session } = useSession();
  const [data, setData] = useState<AutomationSummary | null>(null);
  const [loading, setLoading] = useState(true);

  const hotelId = (session?.user as any)?.hotel_id;

  useEffect(() => {
    if (!hotelId) return;
    const fetchStats = async () => {
      try {
        const res = await fetch(`/api/automation/stats?hotel_id=${hotelId}`);
        const json = await res.json();
        if (json.success) setData(json.stats);
      } catch (err) {
        console.error(err);
      } finally {
        setLoading(false);
      }
    };
    fetchStats();
    const interval = setInterval(fetchStats, 15000);
    return () => clearInterval(interval);
  }, [hotelId]);

  if (loading) {
    return (
      <div className="flex h-64 items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-neutral-400" />
      </div>
    );
  }

  const workflowHealth = data?.workflows
    ? Math.round((data.workflows.active / Math.max(data.workflows.total, 1)) * 100)
    : 0;
  const eventThroughput = data?.events?.throughput1h ?? 0;
  const breachRate = data?.sla?.breached && data.sla.active
    ? Math.round((data.sla.breached / data.sla.active) * 100)
    : 0;

  const cards = [
    { title: 'Workflows', value: data?.workflows?.active ?? 0, icon: Workflow, href: '/dashboard/automation/workflows', description: `${data?.workflows?.running ?? 0} running, ${data?.workflows?.failed ?? 0} failed`, change: { value: `${workflowHealth}% active`, type: workflowHealth > 50 ? 'positive' as const : 'neutral' as const } },
    { title: 'Scheduled Jobs', value: data?.scheduler?.active ?? 0, icon: Calendar, href: '/dashboard/automation/scheduler', description: `${data?.scheduler?.pending ?? 0} pending`, change: { value: `${data?.scheduler?.executedToday ?? 0} today`, type: 'positive' as const } },
    { title: 'Event Throughput', value: eventThroughput, icon: Radio, href: '/dashboard/automation/events', description: `DLQ: ${data?.events?.dlqDepth ?? 0} items`, change: { value: `${data?.events?.subscriptions ?? 0} subscriptions`, type: eventThroughput > 0 ? 'positive' as const : 'neutral' as const } },
    { title: 'Notifications', value: data?.notifications?.sent24h ?? 0, icon: Bell, href: '/dashboard/automation/notifications', description: `${data?.notifications?.rules ?? 0} rules active`, change: { value: `${data?.notifications?.failed24h ?? 0} failed`, type: (data?.notifications?.failed24h ?? 0) > 0 ? 'negative' as const : 'positive' as const } },
    { title: 'Approvals', value: data?.approvals?.pending ?? 0, icon: CheckCircle2, href: '/dashboard/automation/approvals', description: `${data?.approvals?.approved24h ?? 0} approved today` },
    { title: 'SLA Compliance', value: `${data?.sla?.complianceRate ?? 100}%`, icon: Gauge, href: '/dashboard/automation/sla', description: `${data?.sla?.breached ?? 0} breached`, change: { value: `${breachRate}% breach`, type: breachRate > 10 ? 'negative' as const : 'positive' as const } },
  ];

  return (
    <div className="space-y-8 max-w-7xl mx-auto">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight">Automation Platform</h1>
          <p className="text-xs text-neutral-500 mt-1">Enterprise workflow engine, scheduler, event bus, and automation tools</p>
        </div>
      </div>

      <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        {cards.map((card) => (
          <button
            key={card.title}
            onClick={() => router.push(card.href)}
            className="group relative overflow-hidden rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-5 shadow-sm transition-all duration-300 hover:-translate-y-1 hover:shadow-md text-left"
          >
            <div className="flex items-center justify-between mb-3">
              <span className="text-[10px] font-bold text-neutral-400 uppercase tracking-wider">{card.title}</span>
              <card.icon className="h-5 w-5 text-neutral-400 group-hover:text-orange-500 transition-colors" />
            </div>
            <p className="text-2xl font-bold">{card.value}</p>
            <p className="text-[11px] text-neutral-500 mt-1">{card.description}</p>
            {card.change && (
              <div className={`mt-2 text-[10px] font-mono flex items-center gap-1 ${
                card.change.type === 'positive' ? 'text-emerald-600' :
                card.change.type === 'negative' ? 'text-rose-600' : 'text-neutral-400'
              }`}>
                <ArrowUpRight className="h-3 w-3" />
                {card.change.value}
              </div>
            )}
          </button>
        ))}
      </div>

      <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
        {/* Quick Actions */}
        <div className="p-6 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 shadow-sm space-y-4">
          <h3 className="text-sm font-bold">Quick Actions</h3>
          <div className="space-y-2">
            <button onClick={() => router.push('/dashboard/automation/workflows')} className="flex w-full items-center gap-3 rounded-lg px-4 py-3 text-sm font-medium text-neutral-600 dark:text-neutral-400 hover:bg-neutral-50 dark:hover:bg-neutral-900 transition-colors">
              <Play className="h-4 w-4 text-emerald-500" /> Run Workflow
            </button>
            <button onClick={() => router.push('/dashboard/automation/scheduler')} className="flex w-full items-center gap-3 rounded-lg px-4 py-3 text-sm font-medium text-neutral-600 dark:text-neutral-400 hover:bg-neutral-50 dark:hover:bg-neutral-900 transition-colors">
              <Calendar className="h-4 w-4 text-blue-500" /> Schedule Job
            </button>
            <button onClick={() => router.push('/dashboard/automation/notifications')} className="flex w-full items-center gap-3 rounded-lg px-4 py-3 text-sm font-medium text-neutral-600 dark:text-neutral-400 hover:bg-neutral-50 dark:hover:bg-neutral-900 transition-colors">
              <Bell className="h-4 w-4 text-orange-500" /> Create Notification Rule
            </button>
            <button onClick={() => router.push('/dashboard/automation/integrations')} className="flex w-full items-center gap-3 rounded-lg px-4 py-3 text-sm font-medium text-neutral-600 dark:text-neutral-400 hover:bg-neutral-50 dark:hover:bg-neutral-900 transition-colors">
              <Puzzle className="h-4 w-4 text-indigo-500" /> Configure Integration
            </button>
          </div>
        </div>

        {/* System Health */}
        <div className="p-6 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 shadow-sm space-y-4">
          <h3 className="text-sm font-bold">System Health</h3>
          <div className="space-y-3">
            {[
              { label: 'Workflow Engine', status: data?.workflows?.failed === 0 ? 'healthy' : 'warning' },
              { label: 'Scheduler', status: data?.scheduler?.pending === 0 ? 'healthy' : 'healthy' },
              { label: 'Event Bus', status: (data?.events?.dlqDepth ?? 0) === 0 ? 'healthy' : 'warning' },
              { label: 'Circuit Breakers', status: (data?.circuitBreakers?.open ?? 0) === 0 ? 'healthy' : 'critical' },
            ].map((item) => (
              <div key={item.label} className="flex items-center justify-between">
                <span className="text-xs text-neutral-600 dark:text-neutral-400">{item.label}</span>
                <span className={`flex items-center gap-1.5 text-[10px] font-bold uppercase ${
                  item.status === 'healthy' ? 'text-emerald-600' :
                  item.status === 'warning' ? 'text-amber-600' : 'text-rose-600'
                }`}>
                  {item.status === 'healthy' ? <CheckCircle className="h-3 w-3" /> :
                   item.status === 'warning' ? <AlertTriangle className="h-3 w-3" /> :
                   <XCircle className="h-3 w-3" />}
                  {item.status}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Quick Stats */}
        <div className="p-6 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 shadow-sm space-y-4">
          <h3 className="text-sm font-bold">Automation Metrics</h3>
          <div className="space-y-2">
            <div className="flex items-center justify-between py-2 border-b border-neutral-100 dark:border-neutral-800">
              <span className="text-xs text-neutral-500">Circuit Breakers Open</span>
              <span className={`text-sm font-bold ${(data?.circuitBreakers?.open ?? 0) > 0 ? 'text-rose-600' : 'text-emerald-600'}`}>{data?.circuitBreakers?.open ?? 0}</span>
            </div>
            <div className="flex items-center justify-between py-2 border-b border-neutral-100 dark:border-neutral-800">
              <span className="text-xs text-neutral-500">Integrations Active</span>
              <span className="text-sm font-bold">{data?.integrations?.active ?? 0}</span>
            </div>
            <div className="flex items-center justify-between py-2 border-b border-neutral-100 dark:border-neutral-800">
              <span className="text-xs text-neutral-500">API Calls (24h)</span>
              <span className="text-sm font-bold">{data?.integrations?.calls24h ?? 0}</span>
            </div>
            <div className="flex items-center justify-between py-2">
              <span className="text-xs text-neutral-500">Integration Success Rate</span>
              <span className={`text-sm font-bold ${(data?.integrations?.successRate ?? 100) >= 95 ? 'text-emerald-600' : 'text-amber-600'}`}>{data?.integrations?.successRate ?? 100}%</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
