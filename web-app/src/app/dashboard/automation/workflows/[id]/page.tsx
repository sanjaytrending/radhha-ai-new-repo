'use client';

import React, { useState, useEffect } from 'react';
import { useRouter, useParams } from 'next/navigation';
import { useSession } from 'next-auth/react';
import { ArrowLeft, Play, Loader2, RefreshCw, Clock, CheckCircle, XCircle, Activity } from 'lucide-react';
import StatusBadge from '@/components/ui/StatusBadge';

interface Execution {
  id: string;
  status: string;
  trigger_type: string;
  started_at: string;
  completed_at: string;
  duration_ms: number;
  error_message: string;
}

export default function WorkflowDetailPage() {
  const router = useRouter();
  const params = useParams();
  const { data: session } = useSession();
  const [workflow, setWorkflow] = useState<any>(null);
  const [executions, setExecutions] = useState<Execution[]>([]);
  const [version, setVersion] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<'overview' | 'executions' | 'designer'>('overview');

  const hotelId = (session?.user as any)?.hotel_id;
  const wfId = params.id as string;

  const fetchData = async () => {
    if (!hotelId || !wfId) return;
    try {
      const [wfRes, exRes] = await Promise.all([
        fetch(`/api/automation/workflows/${wfId}?hotel_id=${hotelId}`),
        fetch(`/api/automation/workflows/executions?hotel_id=${hotelId}&workflow_id=${wfId}`),
      ]);
      const [wfData, exData] = await Promise.all([wfRes.json(), exRes.json()]);
      if (wfData.success) setWorkflow(wfData.workflow);
      if (exData.success) setExecutions(exData.executions);
    } catch (err) { console.error(err);
    } finally { setLoading(false); }
  };

  useEffect(() => { fetchData(); }, [hotelId, wfId]);

  useEffect(() => {
    if (!workflow) return;
    const fetchVersion = async () => {
      try {
        const res = await fetch(`/api/automation/workflows/versions?hotel_id=${hotelId}&workflow_id=${workflow.id}`);
        const json = await res.json();
        if (json.success && json.version) setVersion(json.version);
      } catch {}
    };
    fetchVersion();
  }, [workflow]);

  const runWorkflow = async () => {
    try {
      const res = await fetch('/api/automation/workflows/executions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ workflow_id: wfId, hotel_id: hotelId, trigger_type: 'manual' }),
      });
      if (res.ok) fetchData();
    } catch (err) { console.error(err); }
  };

  if (loading) return <div className="flex h-64 items-center justify-center"><Loader2 className="h-6 w-6 animate-spin text-neutral-400" /></div>;
  if (!workflow) return <div className="text-center py-12 text-neutral-400">Workflow not found</div>;

  const steps = version?.steps || [];
  const edges = version?.edges || [];

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-4">
          <button onClick={() => router.push('/dashboard/automation/workflows')} className="rounded-lg p-2 hover:bg-neutral-100 dark:hover:bg-neutral-900 transition-colors">
            <ArrowLeft className="h-5 w-5" />
          </button>
          <div>
            <div className="flex items-center gap-3">
              <h1 className="text-2xl font-extrabold tracking-tight">{workflow.name}</h1>
              <StatusBadge variant={workflow.status === 'active' ? 'success' : workflow.status === 'paused' ? 'warning' : 'info'}>{workflow.status}</StatusBadge>
            </div>
            {workflow.description && <p className="text-xs text-neutral-500 mt-1">{workflow.description}</p>}
          </div>
        </div>
        <div className="flex items-center gap-3">
          <button onClick={fetchData} className="rounded-xl p-2.5 border border-neutral-200 dark:border-neutral-800 hover:bg-neutral-50 dark:hover:bg-neutral-900"><RefreshCw className="h-4 w-4" /></button>
          <button onClick={runWorkflow} className="flex items-center gap-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl px-4 py-2 text-sm font-semibold">
            <Play className="h-4 w-4" /> Run
          </button>
        </div>
      </div>

      <div className="flex gap-4 border-b border-neutral-200 dark:border-neutral-800">
        {['overview', 'executions', 'designer'].map(t => (
          <button key={t} onClick={() => setTab(t as any)} className={`pb-3 px-1 text-xs font-bold tracking-wider border-b-2 transition-colors ${tab === t ? 'border-neutral-900 dark:border-white text-neutral-900 dark:text-white' : 'border-transparent text-neutral-400 hover:text-neutral-600'}`}>
            {t === 'overview' ? 'Overview' : t === 'executions' ? 'Executions' : 'Designer'}
          </button>
        ))}
      </div>

      {tab === 'overview' && (
        <div className="grid md:grid-cols-2 gap-6">
          <div className="p-6 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 shadow-sm space-y-4">
            <h3 className="text-sm font-bold">Details</h3>
            <div className="space-y-2 text-xs">
              <div className="flex justify-between"><span className="text-neutral-400">Category</span><span className="font-semibold">{workflow.category}</span></div>
              <div className="flex justify-between"><span className="text-neutral-400">Version</span><span className="font-semibold">v{workflow.version}</span></div>
              <div className="flex justify-between"><span className="text-neutral-400">Status</span><StatusBadge>{workflow.status}</StatusBadge></div>
              <div className="flex justify-between"><span className="text-neutral-400">Steps</span><span className="font-semibold">{steps.length}</span></div>
              <div className="flex justify-between"><span className="text-neutral-400">Created</span><span className="font-semibold">{new Date(workflow.created_at).toLocaleString()}</span></div>
              <div className="flex justify-between"><span className="text-neutral-400">Updated</span><span className="font-semibold">{new Date(workflow.updated_at).toLocaleString()}</span></div>
            </div>
          </div>
          <div className="p-6 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 shadow-sm space-y-4">
            <h3 className="text-sm font-bold">Execution Stats</h3>
            <div className="space-y-2 text-xs">
              <div className="flex justify-between"><span className="text-neutral-400">Total Executions</span><span className="font-semibold">{executions.length}</span></div>
              <div className="flex justify-between"><span className="text-neutral-400">Completed</span><span className="font-semibold text-emerald-600">{executions.filter(e => e.status === 'completed').length}</span></div>
              <div className="flex justify-between"><span className="text-neutral-400">Failed</span><span className="font-semibold text-rose-600">{executions.filter(e => e.status === 'failed').length}</span></div>
              <div className="flex justify-between"><span className="text-neutral-400">Running</span><span className="font-semibold text-blue-600">{executions.filter(e => e.status === 'running').length}</span></div>
            </div>
          </div>

          {steps.length > 0 && (
            <div className="md:col-span-2 p-6 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 shadow-sm space-y-4">
              <h3 className="text-sm font-bold">Workflow Steps ({steps.length})</h3>
              <div className="space-y-2">
                {steps.map((step: any, idx: number) => (
                  <div key={step.id} className="flex items-center gap-3 p-3 rounded-xl bg-neutral-50 dark:bg-neutral-900/50">
                    <span className="w-6 h-6 rounded-full bg-neutral-200 dark:bg-neutral-800 flex items-center justify-center text-[10px] font-bold font-mono">{idx + 1}</span>
                    <div className="flex-1">
                      <span className="text-sm font-semibold">{step.label}</span>
                      <span className="text-[10px] text-neutral-400 ml-2 uppercase font-mono">{step.type}</span>
                    </div>
                    {step.on_failure && <span className="text-[10px] text-neutral-400">on_failure: {step.on_failure}</span>}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {tab === 'executions' && (
        <div className="space-y-3">
          {executions.length === 0 ? (
            <p className="text-sm text-neutral-400 text-center py-12">No executions yet</p>
          ) : (
            executions.map(ex => (
              <div key={ex.id} className="p-4 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 shadow-sm">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    {ex.status === 'completed' ? <CheckCircle className="h-5 w-5 text-emerald-500" /> :
                     ex.status === 'failed' ? <XCircle className="h-5 w-5 text-rose-500" /> :
                     ex.status === 'running' ? <Activity className="h-5 w-5 text-blue-500 animate-pulse" /> :
                     <Clock className="h-5 w-5 text-amber-500" />}
                    <div>
                      <div className="flex items-center gap-2">
                        <StatusBadge variant={ex.status === 'completed' ? 'success' : ex.status === 'failed' ? 'error' : ex.status === 'running' ? 'info' : 'warning'}>{ex.status}</StatusBadge>
                        <span className="text-[10px] text-neutral-400 font-mono">{ex.trigger_type}</span>
                      </div>
                      <div className="flex items-center gap-3 text-[10px] text-neutral-400 font-mono mt-1">
                        <span>Started: {new Date(ex.started_at).toLocaleString()}</span>
                        {ex.duration_ms && <span>Duration: {ex.duration_ms}ms</span>}
                      </div>
                      {ex.error_message && <p className="text-[10px] text-rose-600 mt-1">{ex.error_message}</p>}
                    </div>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {tab === 'designer' && (
        <div className="p-6 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-bold">Workflow Designer v{version?.version || workflow.version}</h3>
            <button onClick={() => router.push(`/dashboard/automation/workflows/editor?id=${wfId}`)} className="text-xs text-orange-500 hover:underline">Edit in Designer</button>
          </div>
          <div className="space-y-3">
            {steps.map((step: any, idx: number) => (
              <div key={step.id} className="flex items-center gap-3 p-3 rounded-xl border border-neutral-200 dark:border-neutral-800">
                <div className={`w-8 h-8 rounded-lg flex items-center justify-center text-xs font-bold ${
                  step.type === 'action' ? 'bg-blue-100 dark:bg-blue-950 text-blue-700' :
                  step.type === 'condition' ? 'bg-amber-100 dark:bg-amber-950 text-amber-700' :
                  step.type === 'parallel' ? 'bg-purple-100 dark:bg-purple-950 text-purple-700' :
                  step.type === 'approval' ? 'bg-rose-100 dark:bg-rose-950 text-rose-700' :
                  step.type === 'delay' ? 'bg-neutral-100 dark:bg-neutral-900 text-neutral-700' :
                  'bg-emerald-100 dark:bg-emerald-950 text-emerald-700'
                }`}>
                  {step.type[0].toUpperCase()}
                </div>
                <div className="flex-1">
                  <p className="text-sm font-semibold">{step.label}</p>
                  <p className="text-[10px] text-neutral-400 font-mono uppercase">{step.type}</p>
                </div>
                {step.retry_policy && (
                  <span className="text-[10px] text-neutral-400">retries: {step.retry_policy.max_attempts || 3}</span>
                )}
              </div>
            ))}
            {steps.length === 0 && <p className="text-sm text-neutral-400 text-center py-8">No steps defined. Use the designer to add steps.</p>}
          </div>
        </div>
      )}
    </div>
  );
}
