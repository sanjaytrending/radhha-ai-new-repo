'use client';

import React, { useState, useEffect } from 'react';
import { useSession } from 'next-auth/react';
import { Calendar, Plus, Loader2, Search, RefreshCw, Clock, Play, Pause } from 'lucide-react';
import StatusBadge from '@/components/ui/StatusBadge';

interface ScheduledJob {
  id: string;
  name: string;
  description: string;
  job_type: string;
  status: string;
  priority: number;
  cron_expression: string;
  recurring_interval: string;
  timezone: string;
  next_run_at: string;
  last_run_at: string;
  run_count: number;
  max_runs: number;
  tags: string[];
}

export default function SchedulerPage() {
  const { data: session } = useSession();
  const [jobs, setJobs] = useState<ScheduledJob[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState({ name: '', jobType: 'cron', cronExpression: '', description: '', priority: 5 });

  const hotelId = (session?.user as any)?.hotel_id;

  const fetchJobs = async () => {
    if (!hotelId) return;
    try {
      const params = new URLSearchParams({ hotel_id: hotelId });
      if (typeFilter) params.set('job_type', typeFilter);
      const res = await fetch(`/api/automation/scheduler?${params}`);
      const json = await res.json();
      if (json.success) setJobs(json.jobs);
    } catch (err) { console.error(err);
    } finally { setLoading(false); }
  };

  useEffect(() => { fetchJobs(); }, [hotelId, typeFilter]);

  const createJob = async () => {
    try {
      const res = await fetch('/api/automation/scheduler', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form, hotelId }),
      });
      if (res.ok) { setShowCreate(false); fetchJobs(); setForm({ name: '', jobType: 'cron', cronExpression: '', description: '', priority: 5 }); }
    } catch (err) { console.error(err); }
  };

  const toggleJob = async (id: string, currentStatus: string) => {
    const newStatus = currentStatus === 'active' ? 'paused' : 'active';
    await fetch(`/api/automation/scheduler/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ hotel_id: hotelId, status: newStatus }),
    });
    fetchJobs();
  };

  const filtered = jobs.filter(j =>
    j.name.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight">Scheduler</h1>
          <p className="text-xs text-neutral-500 mt-1">Schedule cron jobs, recurring tasks, and delayed executions</p>
        </div>
        <button onClick={() => setShowCreate(true)} className="flex items-center gap-2 bg-neutral-950 dark:bg-white text-white dark:text-neutral-950 rounded-xl px-4 py-2 text-sm font-semibold hover:opacity-90">
          <Plus className="h-4 w-4" /> New Job
        </button>
      </div>

      <div className="flex items-center gap-4">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-neutral-400" />
          <input type="text" placeholder="Search jobs..." value={search} onChange={e => setSearch(e.target.value)} className="w-full rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 pl-10 pr-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-neutral-300" />
        </div>
        <select value={typeFilter} onChange={e => setTypeFilter(e.target.value)} className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 px-4 py-2.5 text-sm">
          <option value="">All Types</option>
          <option value="cron">Cron</option>
          <option value="recurring">Recurring</option>
          <option value="one_time">One-Time</option>
          <option value="delayed">Delayed</option>
          <option value="calendar">Calendar</option>
        </select>
        <button onClick={fetchJobs} className="rounded-xl p-2.5 border border-neutral-200 dark:border-neutral-800 hover:bg-neutral-50 dark:hover:bg-neutral-900"><RefreshCw className="h-4 w-4" /></button>
      </div>

      {showCreate && (
        <div className="p-6 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 shadow-sm space-y-4">
          <h3 className="font-bold text-sm">Create Scheduled Job</h3>
          <div className="grid md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-neutral-500 mb-1">Name</label>
              <input type="text" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} className="w-full rounded-lg border border-neutral-200 dark:border-neutral-800 bg-transparent px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-medium text-neutral-500 mb-1">Type</label>
              <select value={form.jobType} onChange={e => setForm({ ...form, jobType: e.target.value })} className="w-full rounded-lg border border-neutral-200 dark:border-neutral-800 bg-transparent px-3 py-2 text-sm">
                <option value="cron">Cron</option>
                <option value="recurring">Recurring</option>
                <option value="one_time">One-Time</option>
                <option value="delayed">Delayed</option>
              </select>
            </div>
            {form.jobType === 'cron' && (
              <div>
                <label className="block text-xs font-medium text-neutral-500 mb-1">Cron Expression</label>
                <input type="text" value={form.cronExpression} onChange={e => setForm({ ...form, cronExpression: e.target.value })} placeholder="*/5 * * * *" className="w-full rounded-lg border border-neutral-200 dark:border-neutral-800 bg-transparent px-3 py-2 text-sm font-mono" />
              </div>
            )}
            <div>
              <label className="block text-xs font-medium text-neutral-500 mb-1">Priority</label>
              <input type="number" value={form.priority} onChange={e => setForm({ ...form, priority: parseInt(e.target.value) || 5 })} min={0} max={10} className="w-full rounded-lg border border-neutral-200 dark:border-neutral-800 bg-transparent px-3 py-2 text-sm" />
            </div>
            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-neutral-500 mb-1">Description</label>
              <input type="text" value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} className="w-full rounded-lg border border-neutral-200 dark:border-neutral-800 bg-transparent px-3 py-2 text-sm" />
            </div>
          </div>
          <div className="flex justify-end gap-3">
            <button onClick={() => setShowCreate(false)} className="px-4 py-2 text-sm rounded-lg border border-neutral-200 dark:border-neutral-800 hover:bg-neutral-50 dark:hover:bg-neutral-900">Cancel</button>
            <button onClick={createJob} className="px-4 py-2 text-sm font-semibold rounded-lg bg-neutral-950 dark:bg-white text-white dark:text-neutral-950 hover:opacity-90">Create</button>
          </div>
        </div>
      )}

      {loading ? (
        <div className="flex h-64 items-center justify-center"><Loader2 className="h-6 w-6 animate-spin text-neutral-400" /></div>
      ) : filtered.length === 0 ? (
        <div className="flex flex-col items-center justify-center h-64 text-neutral-400 space-y-2">
          <Calendar className="h-12 w-12" />
          <p className="text-sm">No scheduled jobs</p>
        </div>
      ) : (
        <div className="grid gap-3">
          {filtered.map((job) => (
            <div key={job.id} className="p-4 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 shadow-sm">
              <div className="flex items-center justify-between">
                <div className="space-y-1">
                  <div className="flex items-center gap-3">
                    <h3 className="font-bold text-sm">{job.name}</h3>
                    <StatusBadge variant={job.status === 'active' ? 'success' : job.status === 'paused' ? 'warning' : job.status === 'completed' ? 'info' : 'neutral'}>{job.status}</StatusBadge>
                    <span className="text-[10px] font-mono uppercase text-neutral-400 bg-neutral-100 dark:bg-neutral-900 px-2 py-0.5 rounded">{job.job_type}</span>
                  </div>
                  <div className="flex items-center gap-4 text-[10px] text-neutral-400 font-mono mt-1">
                    {job.cron_expression && <span className="text-emerald-600 font-bold">{job.cron_expression}</span>}
                    <span>Priority: {job.priority}</span>
                    <span>Runs: {job.run_count}/{job.max_runs}</span>
                    {job.next_run_at && <span className="flex items-center gap-1"><Clock className="h-3 w-3" />{new Date(job.next_run_at).toLocaleString()}</span>}
                  </div>
                </div>
                <button
                  onClick={() => toggleJob(job.id, job.status)}
                  className={`rounded-lg p-2 transition-colors ${job.status === 'active' ? 'text-amber-600 hover:bg-amber-50 dark:hover:bg-amber-950/30' : 'text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/30'}`}
                >
                  {job.status === 'active' ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
