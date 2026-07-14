'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { useSession } from 'next-auth/react';
import { useRouter } from 'next/navigation';
import {
  Building2, Shirt, Search, UtensilsCrossed, Sparkles, Plane, Car,
  CheckSquare, CalendarRange, AlertTriangle, Package, ArrowUpRight,
  Loader2, Bot, Gauge, Zap
} from 'lucide-react';

const OPS_MODULES = [
  { name: 'Housekeeping', path: '/dashboard/housekeeping', icon: Building2, color: 'text-indigo-600 dark:text-indigo-400', bg: 'bg-indigo-50 dark:bg-indigo-950/30' },
  { name: 'Laundry', path: '/dashboard/operations/laundry', icon: Shirt, color: 'text-blue-600 dark:text-blue-400', bg: 'bg-blue-50 dark:bg-blue-950/30' },
  { name: 'Lost & Found', path: '/dashboard/operations/lost-found', icon: Search, color: 'text-amber-600 dark:text-amber-400', bg: 'bg-amber-50 dark:bg-amber-950/30' },
  { name: 'Restaurant POS', path: '/dashboard/operations/restaurant', icon: UtensilsCrossed, color: 'text-orange-600 dark:text-orange-400', bg: 'bg-orange-50 dark:bg-orange-950/30' },
  { name: 'Spa & Wellness', path: '/dashboard/operations/spa', icon: Sparkles, color: 'text-pink-600 dark:text-pink-400', bg: 'bg-pink-50 dark:bg-pink-950/30' },
  { name: 'Transfers', path: '/dashboard/operations/transfers', icon: Plane, color: 'text-sky-600 dark:text-sky-400', bg: 'bg-sky-50 dark:bg-sky-950/30' },
  { name: 'Vehicles', path: '/dashboard/operations/vehicles', icon: Car, color: 'text-emerald-600 dark:text-emerald-400', bg: 'bg-emerald-50 dark:bg-emerald-950/30' },
  { name: 'Tasks', path: '/dashboard/operations/tasks', icon: CheckSquare, color: 'text-violet-600 dark:text-violet-400', bg: 'bg-violet-50 dark:bg-violet-950/30' },
  { name: 'Scheduling', path: '/dashboard/operations/scheduling', icon: CalendarRange, color: 'text-cyan-600 dark:text-cyan-400', bg: 'bg-cyan-50 dark:bg-cyan-950/30' },
  { name: 'Incidents', path: '/dashboard/operations/incidents', icon: AlertTriangle, color: 'text-rose-600 dark:text-rose-400', bg: 'bg-rose-50 dark:bg-rose-950/30' },
  { name: 'Assets', path: '/dashboard/operations/assets', icon: Package, color: 'text-teal-600 dark:text-teal-400', bg: 'bg-teal-50 dark:bg-teal-950/30' },
];

export default function OperationsOverviewPage() {
  const { data: session } = useSession();
  const hotelId = (session?.user as any)?.hotel_id;
  const router = useRouter();
  const [stats, setStats] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);

  const fetchStats = useCallback(async () => {
    if (!hotelId) return;
    try {
      const results = await Promise.allSettled([
        fetch(`/api/operations/tasks?hotel_id=${hotelId}`).then(r => r.json()).then(d => ({ key: 'tasks', value: d.data?.length || 0 })),
        fetch(`/api/operations/incidents?hotel_id=${hotelId}&status=reported`).then(r => r.json()).then(d => ({ key: 'incidents', value: d.data?.length || 0 })),
        fetch(`/api/operations/laundry?hotel_id=${hotelId}&status=pending`).then(r => r.json()).then(d => ({ key: 'laundry', value: d.data?.length || 0 })),
        fetch(`/api/operations/transfers?hotel_id=${hotelId}&status=scheduled`).then(r => r.json()).then(d => ({ key: 'transfers', value: d.data?.length || 0 })),
      ]);
      const s: Record<string, number> = {};
      for (const r of results) {
        if (r.status === 'fulfilled') s[r.value.key] = r.value.value;
      }
      setStats(s);
    } catch (err) { console.error(err); }
    finally { setLoading(false); }
  }, [hotelId]);

  useEffect(() => { fetchStats(); }, [fetchStats]);

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="border-b border-neutral-200 dark:border-neutral-800 pb-5">
        <div className="flex items-center gap-2 mb-1">
          <Zap className="h-5 w-5 text-neutral-500" />
          <h1 className="text-xl font-bold tracking-tight">Operations Platform</h1>
        </div>
        <p className="text-xs text-neutral-500">Manage all hotel operations from a single dashboard.</p>
      </div>

      {/* Quick Stats */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { label: 'Open Tasks', value: stats.tasks || 0, icon: <CheckSquare className="h-4 w-4" />, color: 'text-violet-600' },
          { label: 'Pending Laundry', value: stats.laundry || 0, icon: <Shirt className="h-4 w-4" />, color: 'text-blue-600' },
          { label: 'Active Incidents', value: stats.incidents || 0, icon: <AlertTriangle className="h-4 w-4" />, color: 'text-rose-600' },
          { label: 'Scheduled Transfers', value: stats.transfers || 0, icon: <Plane className="h-4 w-4" />, color: 'text-sky-600' },
        ].map((card, i) => (
          <div key={i} className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-4 shadow-xs">
            <div className="flex items-center justify-between text-neutral-400 mb-2">
              <span className="text-[10px] font-semibold uppercase tracking-wider">{card.label}</span>
              <span className={card.color}>{card.icon}</span>
            </div>
            <div className={`text-2xl font-bold ${card.color}`}>
              {loading ? <Loader2 className="h-4 w-4 animate-spin inline" /> : card.value}
            </div>
          </div>
        ))}
      </div>

      {/* Module Grid */}
      <h2 className="text-xs font-bold uppercase tracking-wider text-neutral-400 pt-2">All Modules</h2>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {OPS_MODULES.map((mod) => (
          <button
            key={mod.name}
            onClick={() => router.push(mod.path)}
            className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-4 shadow-xs hover:shadow-sm hover:border-neutral-300 dark:hover:border-neutral-700 transition-all text-left"
          >
            <div className="flex items-center justify-between mb-3">
              <div className={`flex h-10 w-10 items-center justify-center rounded-lg ${mod.bg}`}>
                <mod.icon className={`h-5 w-5 ${mod.color}`} />
              </div>
              <ArrowUpRight className="h-4 w-4 text-neutral-300" />
            </div>
            <h3 className="text-sm font-bold text-neutral-900 dark:text-white">{mod.name}</h3>
          </button>
        ))}
      </div>

      {/* AI Copilot CTA */}
      <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-gradient-to-r from-indigo-50 to-purple-50 dark:from-indigo-950/20 dark:to-purple-950/20 p-6">
        <div className="flex items-center gap-4">
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-indigo-100 dark:bg-indigo-900">
            <Bot className="h-6 w-6 text-indigo-600 dark:text-indigo-400" />
          </div>
          <div className="flex-1">
            <h3 className="text-sm font-bold text-neutral-900 dark:text-white">AI Operations Copilot</h3>
            <p className="text-xs text-neutral-500 mt-0.5">Ask questions, get insights, and manage operations with natural language.</p>
          </div>
          <button
            onClick={() => router.push('/dashboard/ai-test')}
            className="rounded-lg bg-indigo-600 text-white px-4 py-2 text-xs font-bold hover:bg-indigo-700 transition-colors"
          >
            Open Copilot
          </button>
        </div>
      </div>
    </div>
  );
}
