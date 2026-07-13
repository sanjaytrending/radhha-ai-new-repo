'use client';

import React, { useState, useEffect } from 'react';
import { useSession } from 'next-auth/react';
import { Gauge, Loader2, Search, RefreshCw, AlertTriangle, CheckCircle, Clock } from 'lucide-react';
import StatusBadge from '@/components/ui/StatusBadge';

interface SLAPolicy {
  id: string;
  name: string;
  entity_type: string;
  priority: string;
  response_time_minutes: number;
  resolution_time_minutes: number;
  status: string;
}

interface SLATracking {
  id: string;
  policy_name: string;
  priority: string;
  entity_type: string;
  status: string;
  response_deadline: string;
  resolution_deadline: string;
  response_breached: boolean;
  resolution_breached: boolean;
}

interface SLABreach {
  id: string;
  breach_type: string;
  severity: string;
  policy_name: string;
  created_at: string;
}

export default function SLAPage() {
  const { data: session } = useSession();
  const [policies, setPolicies] = useState<SLAPolicy[]>([]);
  const [tracking, setTracking] = useState<SLATracking[]>([]);
  const [breaches, setBreaches] = useState<SLABreach[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<'policies' | 'tracking' | 'breaches'>('tracking');

  const hotelId = (session?.user as any)?.hotel_id;

  const fetchData = async () => {
    if (!hotelId) return;
    try {
      const [polRes, trkRes, brRes] = await Promise.all([
        fetch(`/api/automation/sla?hotel_id=${hotelId}`),
        fetch(`/api/automation/sla/tracking?hotel_id=${hotelId}`),
        fetch(`/api/automation/sla/breaches?hotel_id=${hotelId}`),
      ]);
      const [polData, trkData, brData] = await Promise.all([polRes.json(), trkRes.json(), brRes.json()]);
      if (polData.success) setPolicies(polData.policies);
      if (trkData.success) setTracking(trkData.tracking);
      if (brData.success) setBreaches(brData.breaches);
    } catch (err) { console.error(err);
    } finally { setLoading(false); }
  };

  useEffect(() => { fetchData(); }, [hotelId]);

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight">SLA Management</h1>
          <p className="text-xs text-neutral-500 mt-1">Service level agreements, tracking, and breach detection</p>
        </div>
        <button onClick={fetchData} className="rounded-xl p-2.5 border border-neutral-200 dark:border-neutral-800 hover:bg-neutral-50 dark:hover:bg-neutral-900"><RefreshCw className="h-4 w-4" /></button>
      </div>

      <div className="flex gap-4 border-b border-neutral-200 dark:border-neutral-800">
        {['tracking', 'policies', 'breaches'].map(t => (
          <button key={t} onClick={() => setTab(t as any)} className={`pb-3 px-1 text-xs font-bold tracking-wider border-b-2 transition-colors ${tab === t ? 'border-neutral-900 dark:border-white text-neutral-900 dark:text-white' : 'border-transparent text-neutral-400 hover:text-neutral-600'}`}>
            {t === 'tracking' ? 'Active Tracking' : t === 'policies' ? 'Policies' : 'Breaches'} {t === 'breaches' && breaches.length > 0 && <span className="ml-1 bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-400 px-1.5 py-0.5 rounded text-[9px]">{breaches.length}</span>}
          </button>
        ))}
      </div>

      {loading ? <div className="flex h-64 items-center justify-center"><Loader2 className="h-6 w-6 animate-spin text-neutral-400" /></div> : (
        <>
          {tab === 'policies' && (
            <div className="grid gap-3">
              {policies.map(pol => (
                <div key={pol.id} className="p-4 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 shadow-sm">
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="flex items-center gap-3">
                        <h3 className="font-bold text-sm">{pol.name}</h3>
                        <StatusBadge variant={pol.status === 'active' ? 'success' : 'neutral'}>{pol.status}</StatusBadge>
                        <span className="text-[10px] font-mono uppercase text-neutral-400 bg-neutral-100 dark:bg-neutral-900 px-2 py-0.5 rounded">{pol.priority}</span>
                      </div>
                      <div className="flex items-center gap-4 text-[10px] text-neutral-400 font-mono mt-1">
                        <span>Entity: {pol.entity_type}</span>
                        <span>Response: {pol.response_time_minutes}m</span>
                        <span>Resolution: {pol.resolution_time_minutes}m</span>
                      </div>
                    </div>
                  </div>
                </div>
              ))}
              {policies.length === 0 && <p className="text-sm text-neutral-400 text-center py-12">No SLA policies</p>}
            </div>
          )}

          {tab === 'tracking' && (
            <div className="grid gap-3">
              {tracking.map(trk => (
                <div key={trk.id} className="p-4 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 shadow-sm">
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="flex items-center gap-3">
                        <h3 className="font-bold text-sm">{trk.policy_name}</h3>
                        <StatusBadge variant={trk.response_breached || trk.resolution_breached ? 'error' : trk.status === 'active' ? 'success' : 'neutral'}>{trk.status}</StatusBadge>
                      </div>
                      <div className="flex items-center gap-4 text-[10px] text-neutral-400 font-mono mt-1">
                        <span>Entity: {trk.entity_type}</span>
                        <span className={trk.response_breached ? 'text-rose-600 font-bold' : ''}>Response: {new Date(trk.response_deadline).toLocaleString()}</span>
                        <span className={trk.resolution_breached ? 'text-rose-600 font-bold' : ''}>Resolution: {new Date(trk.resolution_deadline).toLocaleString()}</span>
                      </div>
                    </div>
                  </div>
                </div>
              ))}
              {tracking.length === 0 && <p className="text-sm text-neutral-400 text-center py-12">No active SLA tracking</p>}
            </div>
          )}

          {tab === 'breaches' && (
            <div className="grid gap-3">
              {breaches.map(br => (
                <div key={br.id} className="p-4 rounded-2xl border border-rose-200 dark:border-rose-900/30 bg-white dark:bg-neutral-950 shadow-sm">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <AlertTriangle className="h-4 w-4 text-rose-500" />
                      <div>
                        <span className="font-bold text-sm">{br.policy_name}</span>
                        <StatusBadge variant={br.severity === 'critical' ? 'error' : br.severity === 'warning' ? 'warning' : 'info'}>{br.severity}</StatusBadge>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <StatusBadge variant="error">{br.breach_type}</StatusBadge>
                      <span className="text-[10px] text-neutral-400">{new Date(br.created_at).toLocaleString()}</span>
                    </div>
                  </div>
                </div>
              ))}
              {breaches.length === 0 && <p className="text-sm text-emerald-600 flex items-center justify-center py-12 gap-2"><CheckCircle className="h-4 w-4" /> No SLA breaches</p>}
            </div>
          )}
        </>
      )}
    </div>
  );
}
