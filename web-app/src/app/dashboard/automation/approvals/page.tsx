'use client';

import React, { useState, useEffect } from 'react';
import { useSession } from 'next-auth/react';
import { CheckCircle2, Loader2, Search, RefreshCw, Check, X, Clock, User } from 'lucide-react';
import StatusBadge from '@/components/ui/StatusBadge';

interface ApprovalRequest {
  id: string;
  title: string;
  description: string;
  entity_type: string;
  status: string;
  approval_strategy: string;
  current_step: number;
  total_steps: number;
  requested_by: string;
  requested_at: string;
}

export default function ApprovalsPage() {
  const { data: session } = useSession();
  const [approvals, setApprovals] = useState<ApprovalRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  const hotelId = (session?.user as any)?.hotel_id;
  const userId = (session?.user as any)?.id;

  const fetchApprovals = async () => {
    if (!hotelId) return;
    try {
      const params = new URLSearchParams({ hotel_id: hotelId });
      if (statusFilter) params.set('status', statusFilter);
      const res = await fetch(`/api/automation/approvals?${params}`);
      const json = await res.json();
      if (json.success) setApprovals(json.approvals);
    } catch (err) { console.error(err);
    } finally { setLoading(false); }
  };

  useEffect(() => { fetchApprovals(); }, [hotelId, statusFilter]);

  const handleDecision = async (id: string, decision: 'approved' | 'rejected') => {
    await fetch('/api/automation/approvals', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ hotel_id: hotelId, approval_id: id, user_id: userId, decision }),
    });
    fetchApprovals();
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight">Approvals</h1>
          <p className="text-xs text-neutral-500 mt-1">Multi-step approval workflows with delegation and escalation</p>
        </div>
      </div>

      <div className="flex items-center gap-4">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-neutral-400" />
          <input type="text" placeholder="Search approvals..." value={search} onChange={e => setSearch(e.target.value)} className="w-full rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 pl-10 pr-4 py-2.5 text-sm" />
        </div>
        <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)} className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 px-4 py-2.5 text-sm">
          <option value="">All Status</option>
          <option value="pending">Pending</option>
          <option value="approved">Approved</option>
          <option value="rejected">Rejected</option>
          <option value="escalated">Escalated</option>
        </select>
        <button onClick={fetchApprovals} className="rounded-xl p-2.5 border border-neutral-200 dark:border-neutral-800 hover:bg-neutral-50 dark:hover:bg-neutral-900"><RefreshCw className="h-4 w-4" /></button>
      </div>

      {loading ? <div className="flex h-64 items-center justify-center"><Loader2 className="h-6 w-6 animate-spin text-neutral-400" /></div> : approvals.length === 0 ? (
        <div className="flex flex-col items-center justify-center h-64 text-neutral-400 space-y-2">
          <CheckCircle2 className="h-12 w-12" />
          <p className="text-sm">No approval requests</p>
        </div>
      ) : (
        <div className="grid gap-3">
          {approvals.map(apr => (
            <div key={apr.id} className="p-4 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 shadow-sm">
              <div className="flex items-start justify-between">
                <div className="space-y-1">
                  <div className="flex items-center gap-3">
                    <h3 className="font-bold text-sm">{apr.title}</h3>
                    <StatusBadge variant={apr.status === 'approved' ? 'success' : apr.status === 'rejected' ? 'error' : apr.status === 'escalated' ? 'warning' : 'info'}>{apr.status}</StatusBadge>
                  </div>
                  {apr.description && <p className="text-xs text-neutral-500">{apr.description}</p>}
                  <div className="flex items-center gap-4 text-[10px] text-neutral-400 font-mono mt-1">
                    <span>Entity: {apr.entity_type}</span>
                    <span>Strategy: {apr.approval_strategy}</span>
                    <span>Step: {apr.current_step}/{apr.total_steps}</span>
                    <span className="flex items-center gap-1"><Clock className="h-3 w-3" />{new Date(apr.requested_at).toLocaleString()}</span>
                  </div>
                </div>
                {apr.status === 'pending' && (
                  <div className="flex items-center gap-2">
                    <button onClick={() => handleDecision(apr.id, 'approved')} className="flex items-center gap-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-1.5 text-xs font-semibold"><Check className="h-3 w-3" /> Approve</button>
                    <button onClick={() => handleDecision(apr.id, 'rejected')} className="flex items-center gap-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white px-3 py-1.5 text-xs font-semibold"><X className="h-3 w-3" /> Reject</button>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
