'use client';

import React, { useState, useEffect } from 'react';
import {
  RefreshCw,
  Clock,
  Play,
  XCircle,
  RotateCcw,
  Search,
  AlertTriangle,
  CheckCircle2,
  Loader2,
  Zap,
  Activity,
  SkipForward,
} from 'lucide-react';

interface JobItem {
  id: string;
  hotel_id: string | null;
  source: string;
  status: string;
  retry_count: number;
  max_retries: number;
  last_error: string | null;
  created_at: string;
  last_attempt_at: string | null;
}

interface JobStats {
  running: number;
  queued: number;
  failed: number;
  dead_letter: number;
  avg_retries: number;
  total: number;
}

export default function BackgroundJobs() {
  const [items, setItems] = useState<JobItem[]>([]);
  const [stats, setStats] = useState<JobStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState('');
  const [sourceSearch, setSourceSearch] = useState('');
  const [expandedRow, setExpandedRow] = useState<string | null>(null);
  const [lastRefreshed, setLastRefreshed] = useState<Date>(new Date());

  const fetchJobs = async () => {
    try {
      const params = new URLSearchParams();
      if (statusFilter) params.set('status', statusFilter);
      if (sourceSearch) params.set('source', sourceSearch);
      const res = await fetch(`/api/super-admin/jobs?${params.toString()}`);
      if (!res.ok) throw new Error('Failed to fetch jobs');
      const data = await res.json();
      setItems(data.items);
      setStats(data.stats);
      setLastRefreshed(new Date());
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchJobs();
    const interval = setInterval(fetchJobs, 30000);
    return () => clearInterval(interval);
  }, [statusFilter, sourceSearch]);

  const handleAction = async (action: string, jobId: string) => {
    setActionLoading(jobId);
    try {
      const res = await fetch('/api/super-admin/jobs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, jobId }),
      });
      if (!res.ok) throw new Error('Action failed');
      fetchJobs();
    } catch (err) {
      console.error(err);
    } finally {
      setActionLoading(null);
    }
  };

  const statusBadge = (status: string) => {
    const map: Record<string, string> = {
      pending: 'bg-amber-100 text-amber-800 dark:bg-amber-950/40 dark:text-amber-400',
      processing: 'bg-blue-100 text-blue-800 dark:bg-blue-950/40 dark:text-blue-400',
      completed: 'bg-green-100 text-green-800 dark:bg-green-950/40 dark:text-green-400',
      failed: 'bg-rose-100 text-rose-800 dark:bg-rose-950/40 dark:text-rose-400',
      dead: 'bg-neutral-100 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-400',
    };
    return map[status] || 'bg-neutral-100 text-neutral-600';
  };

  return (
    <div className="space-y-8 max-w-7xl mx-auto">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">Background Jobs</h2>
          <p className="text-sm text-neutral-500 dark:text-neutral-400">
            Monitor retry queues, failed jobs, and dead letters across the platform.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <span className="flex items-center gap-1.5 text-xs text-neutral-400 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 px-3 py-1.5 rounded-lg shadow-2xs font-medium">
            <Clock className="h-3.5 w-3.5" />
            Updated {lastRefreshed.toLocaleTimeString()}
          </span>
          <button
            onClick={fetchJobs}
            className="flex items-center gap-2 bg-neutral-950 dark:bg-white text-white dark:text-neutral-950 rounded-xl px-4 py-2 text-sm font-semibold hover:opacity-90 transition-all shadow-xs"
          >
            <RefreshCw className="h-4 w-4" />
            Refresh
          </button>
        </div>
      </div>

      {loading ? (
        <div className="flex h-[40vh] items-center justify-center">
          <Loader2 className="h-8 w-8 animate-spin text-neutral-400" />
        </div>
      ) : stats ? (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
            {[
              { label: 'Running', val: stats.running, color: 'text-blue-600 dark:text-blue-400', icon: Activity },
              { label: 'Queued', val: stats.queued, color: 'text-amber-600 dark:text-amber-400', icon: Clock },
              { label: 'Failed', val: stats.failed, color: 'text-rose-600 dark:text-rose-400', icon: AlertTriangle },
              { label: 'Dead Letter', val: stats.dead_letter, color: 'text-neutral-600 dark:text-neutral-400', icon: XCircle },
              { label: 'Avg Retries', val: stats.avg_retries.toFixed(1), color: 'text-indigo-600 dark:text-indigo-400', icon: RotateCcw },
            ].map((item, idx) => {
              const Icon = item.icon;
              return (
                <div key={idx} className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 shadow-2xs">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-semibold text-neutral-400">{item.label}</p>
                    <Icon className="h-4 w-4 text-neutral-400" />
                  </div>
                  <p className={`text-2xl font-bold tracking-tight mt-1.5 ${item.color}`}>{item.val}</p>
                </div>
              );
            })}
          </div>

          <section className="space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold uppercase tracking-wider text-neutral-400">Job Queue</h3>
              <div className="flex items-center gap-3">
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="border border-neutral-200 dark:border-neutral-800 rounded-lg px-3 py-1.5 text-xs bg-white dark:bg-neutral-900"
                >
                  <option value="">All Status</option>
                  <option value="pending">Pending</option>
                  <option value="processing">Processing</option>
                  <option value="completed">Completed</option>
                  <option value="failed">Failed</option>
                  <option value="dead">Dead</option>
                </select>
                <div className="relative max-w-xs">
                  <Search className="absolute left-3 top-2.5 h-4 w-4 text-neutral-400" />
                  <input
                    type="text"
                    placeholder="Search source..."
                    value={sourceSearch}
                    onChange={(e) => setSourceSearch(e.target.value)}
                    className="w-full pl-9 pr-4 py-1.5 border border-neutral-200 dark:border-neutral-800 rounded-lg bg-neutral-50 dark:bg-neutral-950 text-xs focus:outline-hidden"
                  />
                </div>
              </div>
            </div>

            <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl overflow-hidden shadow-2xs">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-neutral-100 dark:border-neutral-800 bg-neutral-50/50 dark:bg-neutral-900/50 text-xs font-bold text-neutral-500 uppercase">
                      <th className="px-6 py-4">Source</th>
                      <th className="px-6 py-4">Status</th>
                      <th className="px-6 py-4">Retries</th>
                      <th className="px-6 py-4">Created</th>
                      <th className="px-6 py-4">Last Attempt</th>
                      <th className="px-6 py-4">Error</th>
                      <th className="px-6 py-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800/80 text-sm">
                    {items.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="text-center py-10 text-neutral-400">No jobs found.</td>
                      </tr>
                    ) : (
                      items.map((job) => (
                        <React.Fragment key={job.id}>
                          <tr className="hover:bg-neutral-50/40 dark:hover:bg-neutral-850/40 transition-colors">
                            <td className="px-6 py-4 font-mono text-xs font-semibold text-neutral-900 dark:text-white">
                              {job.source}
                            </td>
                            <td className="px-6 py-4">
                              <span className={`inline-block px-2 py-0.5 rounded-full text-xs font-semibold uppercase ${statusBadge(job.status)}`}>
                                {job.status}
                              </span>
                            </td>
                            <td className="px-6 py-4 text-xs text-neutral-500">
                              {job.retry_count}/{job.max_retries}
                            </td>
                            <td className="px-6 py-4 text-xs text-neutral-400 font-mono">
                              {new Date(job.created_at).toLocaleString()}
                            </td>
                            <td className="px-6 py-4 text-xs text-neutral-400 font-mono">
                              {job.last_attempt_at ? new Date(job.last_attempt_at).toLocaleString() : '-'}
                            </td>
                            <td className="px-6 py-4 max-w-[200px]">
                              {job.last_error ? (
                                <button
                                  onClick={() => setExpandedRow(expandedRow === job.id ? null : job.id)}
                                  className="text-xs text-rose-600 hover:text-rose-700 truncate block max-w-[180px] text-left"
                                >
                                  {expandedRow === job.id ? job.last_error : `${job.last_error.slice(0, 40)}...`}
                                </button>
                              ) : (
                                <span className="text-xs text-neutral-400">-</span>
                              )}
                            </td>
                            <td className="px-6 py-4 text-right">
                              <div className="flex items-center justify-end gap-1.5">
                                {job.status === 'failed' || job.status === 'dead' ? (
                                  <button
                                    onClick={() => handleAction('retry-job', job.id)}
                                    disabled={actionLoading === job.id}
                                    className="p-1.5 rounded-lg text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/40 disabled:opacity-40"
                                    title="Retry"
                                  >
                                    <RotateCcw className="h-3.5 w-3.5" />
                                  </button>
                                ) : null}
                                {job.status === 'pending' || job.status === 'processing' ? (
                                  <button
                                    onClick={() => handleAction('cancel-job', job.id)}
                                    disabled={actionLoading === job.id}
                                    className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 disabled:opacity-40"
                                    title="Cancel"
                                  >
                                    <XCircle className="h-3.5 w-3.5" />
                                  </button>
                                ) : null}
                                {job.status === 'dead' ? (
                                  <button
                                    onClick={() => handleAction('replay-job', job.id)}
                                    disabled={actionLoading === job.id}
                                    className="p-1.5 rounded-lg text-green-600 hover:bg-green-50 dark:hover:bg-green-950/40 disabled:opacity-40"
                                    title="Replay"
                                  >
                                    <SkipForward className="h-3.5 w-3.5" />
                                  </button>
                                ) : null}
                              </div>
                            </td>
                          </tr>
                        </React.Fragment>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </section>
        </>
      ) : null}
    </div>
  );
}
