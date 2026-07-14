'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useSession } from 'next-auth/react';
import { Zap, Loader2, RefreshCw, Shield, AlertTriangle, CheckCircle } from 'lucide-react';
import StatusBadge from '@/components/ui/StatusBadge';

interface CircuitBreaker {
  id: string;
  circuit_name: string;
  state: string;
  failure_count: number;
  success_count: number;
  threshold: number;
  recovery_timeout_ms: number;
  last_failure_at: string;
  last_success_at: string;
  last_state_change_at: string;
  last_error?: string;
}

export default function CircuitBreakersPage() {
  const { data: session } = useSession();
  const [breakers, setBreakers] = useState<CircuitBreaker[]>([]);
  const [loading, setLoading] = useState(true);

  const hotelId = (session?.user as any)?.hotel_id;

  const fetchData = async () => {
    if (!hotelId) return;
    try {
      const res = await fetch(`/api/automation/circuit-breakers?hotel_id=${hotelId}`);
      const json = await res.json();
      if (json.success) setBreakers(json.circuits);
    } catch (err) { console.error(err);
    } finally { setLoading(false); }
  };

  useEffect(() => { fetchData(); }, [hotelId]);

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight">Circuit Breakers</h1>
          <p className="text-xs text-neutral-500 mt-1">Resilience patterns for external service integration</p>
        </div>
        <button onClick={fetchData} className="rounded-xl p-2.5 border border-neutral-200 dark:border-neutral-800 hover:bg-neutral-50 dark:hover:bg-neutral-900"><RefreshCw className="h-4 w-4" /></button>
      </div>

      {loading ? <div className="flex h-64 items-center justify-center"><Loader2 className="h-6 w-6 animate-spin text-neutral-400" /></div> : (
        <div className="grid gap-3">
          {breakers.map(cb => (
            <div key={cb.id} className="p-4 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 shadow-sm">
              <div className="flex items-center justify-between">
                <div className="space-y-1">
                  <div className="flex items-center gap-3">
                    <Shield className={`h-4 w-4 ${cb.state === 'open' ? 'text-rose-500' : cb.state === 'half_open' ? 'text-amber-500' : 'text-emerald-500'}`} />
                    <h3 className="font-bold text-sm">{cb.circuit_name}</h3>
                    <StatusBadge variant={cb.state === 'closed' ? 'success' : cb.state === 'half_open' ? 'warning' : 'error'}>{cb.state}</StatusBadge>
                  </div>
                  <div className="flex items-center gap-4 text-[10px] text-neutral-400 font-mono mt-1">
                    <span>Failures: {cb.failure_count}/{cb.threshold}</span>
                    <span>Successes: {cb.success_count}</span>
                    <span>Timeout: {(cb.recovery_timeout_ms / 1000).toFixed(0)}s</span>
                    {cb.last_state_change_at && <span>Last change: {new Date(cb.last_state_change_at).toLocaleString()}</span>}
                  </div>
                  {cb.last_error && <p className="text-[10px] text-rose-600 mt-1">Last error: {cb.last_error}</p>}
                </div>
                <div className="flex items-center gap-2">
                  {cb.state === 'open' && <AlertTriangle className="h-5 w-5 text-rose-500" />}
                  {cb.state === 'closed' && <CheckCircle className="h-5 w-5 text-emerald-500" />}
                  {cb.state === 'half_open' && <Zap className="h-5 w-5 text-amber-500" />}
                </div>
              </div>
            </div>
          ))}
          {breakers.length === 0 && (
            <div className="flex flex-col items-center justify-center h-64 text-neutral-400 space-y-2">
              <Zap className="h-12 w-12" />
              <p className="text-sm">No circuit breakers configured</p>
              <p className="text-[10px]">Circuit breakers are automatically created when integration endpoints are called</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
