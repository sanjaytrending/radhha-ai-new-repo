'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { useSession } from 'next-auth/react';
import { CheckSquare, Clock, CheckCircle2, AlertTriangle, UserCheck, Plus, Filter } from 'lucide-react';
import StatusBadge from '@/components/ui/StatusBadge';
import { PageHeader, StatsCards, LoadingSkeleton, EmptyState, SectionCard, SimpleModal, formatDate, getInitials, avatarColor } from '@/components/operations/shared';

const PRIORITY_META: Record<string, { label: string; variant: 'error' | 'warning' | 'info' | 'neutral' | 'success'; color: string }> = {
  critical: { label: 'Critical', variant: 'error', color: 'text-red-600' },
  urgent: { label: 'Urgent', variant: 'error', color: 'text-rose-600' },
  high: { label: 'High', variant: 'warning', color: 'text-orange-600' },
  medium: { label: 'Medium', variant: 'neutral', color: 'text-amber-600' },
  low: { label: 'Low', variant: 'success', color: 'text-emerald-600' },
};

const DEPARTMENTS = ['housekeeping','maintenance','front_office','restaurant','spa','security','admin','laundry','concierge','management'];

export default function TasksPage() {
  const { data: session } = useSession();
  const hotelId = (session?.user as any)?.hotel_id;
  const [tasks, setTasks] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [deptFilter, setDeptFilter] = useState('');

  const fetchTasks = useCallback(async () => {
    if (!hotelId) return;
    setLoading(true);
    try {
      const params = new URLSearchParams({ hotel_id: hotelId });
      if (deptFilter) params.set('department', deptFilter);
      const res = await window.fetch(`/api/operations/tasks?${params}`);
      const d = await res.json();
      if (d.success) setTasks(d.data || []);
    } catch (err) { console.error(err); }
    finally { setLoading(false); }
  }, [hotelId, deptFilter]);

  useEffect(() => { fetchTasks(); }, [fetchTasks]);

  const pending = tasks.filter(t => t.status === 'pending');
  const inProgress = tasks.filter(t => t.status === 'in_progress');
  const completed = tasks.filter(t => t.status === 'completed' || t.status === 'verified');

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <PageHeader title="Task Management" description="Assign and track operational tasks across departments." onRefresh={fetchTasks} />

      <StatsCards cards={[
        { label: 'Pending', value: pending.length, icon: <Clock className="h-4 w-4" />, color: 'text-amber-600 dark:text-amber-400' },
        { label: 'In Progress', value: inProgress.length, icon: <CheckSquare className="h-4 w-4" />, color: 'text-blue-600 dark:text-blue-400' },
        { label: 'Completed', value: completed.length, icon: <CheckCircle2 className="h-4 w-4" />, color: 'text-emerald-600 dark:text-emerald-400' },
        { label: 'Total', value: tasks.length, icon: <AlertTriangle className="h-4 w-4" />, color: 'text-indigo-600 dark:text-indigo-400' },
      ]} />

      <div className="flex gap-2 flex-wrap">
        <button onClick={() => setDeptFilter('')} className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${!deptFilter ? 'bg-neutral-900 text-white dark:bg-white dark:text-neutral-950' : 'border border-neutral-200 dark:border-neutral-800'}`}>All</button>
        {DEPARTMENTS.map(d => (
          <button key={d} onClick={() => setDeptFilter(d)} className={`rounded-lg px-3 py-1.5 text-xs font-semibold capitalize transition-colors ${deptFilter === d ? 'bg-neutral-900 text-white dark:bg-white dark:text-neutral-950' : 'border border-neutral-200 dark:border-neutral-800 hover:bg-neutral-50'}`}>{d.replace('_', ' ')}</button>
        ))}
      </div>

      {loading ? <LoadingSkeleton /> : tasks.length === 0 ? (
        <EmptyState icon={<CheckSquare className="h-8 w-8" />} title="No tasks" description="Create tasks for your team." />
      ) : (
        <SectionCard title="Operations Tasks" icon={<CheckSquare className="h-3.5 w-3.5" />}>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-neutral-200 dark:border-neutral-800 bg-neutral-50/50 dark:bg-neutral-900/30 text-neutral-400">
                  <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Task</th>
                  <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Dept</th>
                  <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Priority</th>
                  <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Status</th>
                  <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Assigned To</th>
                  <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Due</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 dark:divide-neutral-900">
                {tasks.map(t => {
                  const pMeta = PRIORITY_META[t.priority];
                  return (
                    <tr key={t.id} className="hover:bg-neutral-50/50 dark:hover:bg-neutral-900/20 transition-colors">
                      <td className="px-4 py-3"><div className="font-semibold text-neutral-900 dark:text-white text-xs">{t.title}</div></td>
                      <td className="px-4 py-3 capitalize text-neutral-500">{t.department?.replace('_', ' ')}</td>
                      <td className="px-4 py-3"><span className={`font-semibold text-[11px] ${pMeta?.color}`}>{pMeta?.label || t.priority}</span></td>
                      <td className="px-4 py-3"><StatusBadge variant={t.status === 'completed' || t.status === 'verified' ? 'success' : t.status === 'in_progress' ? 'warning' : t.status === 'pending' ? 'neutral' : 'info'}>{t.status}</StatusBadge></td>
                      <td className="px-4 py-3">{t.assigned_name ? <span className="flex items-center gap-1"><UserCheck className="h-3 w-3" />{t.assigned_name}</span> : '—'}</td>
                      <td className="px-4 py-3 text-neutral-400 font-mono text-[10px]">{t.due_date ? formatDate(t.due_date) : '—'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </SectionCard>
      )}
    </div>
  );
}