'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useSession } from 'next-auth/react';
import { Workflow, Plus, Play, Loader2, Search, RefreshCw, CheckCircle, XCircle, Clock } from 'lucide-react';
import StatusBadge from '@/components/ui/StatusBadge';

interface WorkflowDef {
  id: string;
  name: string;
  description: string;
  category: string;
  status: string;
  version: number;
  created_at: string;
  updated_at: string;
}

export default function WorkflowsPage() {
  const router = useRouter();
  const { data: session } = useSession();
  const [workflows, setWorkflows] = useState<WorkflowDef[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  const hotelId = (session?.user as any)?.hotel_id;

  const fetchWorkflows = async () => {
    if (!hotelId) return;
    try {
      const params = new URLSearchParams({ hotel_id: hotelId });
      if (statusFilter) params.set('status', statusFilter);
      const res = await fetch(`/api/automation/workflows?${params}`);
      const json = await res.json();
      if (json.success) setWorkflows(json.workflows);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { fetchWorkflows(); }, [hotelId, statusFilter]);

  const filtered = workflows.filter(w =>
    w.name.toLowerCase().includes(search.toLowerCase()) ||
    w.description?.toLowerCase().includes(search.toLowerCase())
  );

  const runWorkflow = async (id: string) => {
    try {
      const res = await fetch('/api/automation/workflows/executions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ workflow_id: id, hotel_id: hotelId, trigger_type: 'manual' }),
      });
      const json = await res.json();
      if (json.success) router.push('/dashboard/automation/workflows');
    } catch (err) {
      console.error(err);
    }
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight">Workflows</h1>
          <p className="text-xs text-neutral-500 mt-1">Design, manage, and execute automation workflows</p>
        </div>
        <button onClick={() => router.push('/dashboard/automation/workflows/editor')} className="flex items-center gap-2 bg-neutral-950 dark:bg-white text-white dark:text-neutral-950 rounded-xl px-4 py-2 text-sm font-semibold hover:opacity-90 transition-all">
          <Plus className="h-4 w-4" /> New Workflow
        </button>
      </div>

      <div className="flex items-center gap-4">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-neutral-400" />
          <input
            type="text"
            placeholder="Search workflows..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="w-full rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 pl-10 pr-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-neutral-300 dark:focus:ring-neutral-700"
          />
        </div>
        <select
          value={statusFilter}
          onChange={e => setStatusFilter(e.target.value)}
          className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-neutral-300"
        >
          <option value="">All Status</option>
          <option value="draft">Draft</option>
          <option value="active">Active</option>
          <option value="paused">Paused</option>
          <option value="archived">Archived</option>
        </select>
        <button onClick={fetchWorkflows} className="rounded-xl p-2.5 border border-neutral-200 dark:border-neutral-800 hover:bg-neutral-50 dark:hover:bg-neutral-900 transition-colors">
          <RefreshCw className="h-4 w-4" />
        </button>
      </div>

      {loading ? (
        <div className="flex h-64 items-center justify-center"><Loader2 className="h-6 w-6 animate-spin text-neutral-400" /></div>
      ) : filtered.length === 0 ? (
        <div className="flex flex-col items-center justify-center h-64 text-neutral-400 space-y-2">
          <Workflow className="h-12 w-12" />
          <p className="text-sm">No workflows found</p>
          <button onClick={() => router.push('/dashboard/automation/workflows/editor')} className="text-xs text-orange-500 hover:underline">Create your first workflow</button>
        </div>
      ) : (
        <div className="grid gap-4">
          {filtered.map((wf) => (
            <div
              key={wf.id}
              className="p-5 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 shadow-sm hover:shadow-md transition-all cursor-pointer"
              onClick={() => router.push(`/dashboard/automation/workflows/${wf.id}`)}
            >
              <div className="flex items-start justify-between">
                <div className="space-y-1">
                  <div className="flex items-center gap-3">
                    <h3 className="font-bold text-sm">{wf.name}</h3>
                    <StatusBadge variant={wf.status === 'active' ? 'success' : wf.status === 'paused' ? 'warning' : wf.status === 'draft' ? 'info' : 'neutral'}>{wf.status}</StatusBadge>
                  </div>
                  {wf.description && <p className="text-xs text-neutral-500">{wf.description}</p>}
                  <div className="flex items-center gap-4 text-[10px] text-neutral-400 font-mono mt-2">
                    <span>v{wf.version}</span>
                    <span>{wf.category}</span>
                    <span>Updated {new Date(wf.updated_at).toLocaleDateString()}</span>
                  </div>
                </div>
                <button
                  onClick={e => { e.stopPropagation(); runWorkflow(wf.id); }}
                  className="flex items-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-1.5 text-xs font-semibold transition-colors"
                >
                  <Play className="h-3 w-3" /> Run
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
