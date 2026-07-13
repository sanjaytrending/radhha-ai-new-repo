'use client';

import React, { useState, useEffect } from 'react';
import { useSession } from 'next-auth/react';
import { Puzzle, Plus, Loader2, Search, RefreshCw, Globe, Key, Activity } from 'lucide-react';
import StatusBadge from '@/components/ui/StatusBadge';

interface Endpoint {
  id: string;
  name: string;
  description: string;
  type: string;
  provider: string;
  base_url: string;
  status: string;
  health_status: string;
  created_at: string;
}

interface ApiKey {
  id: string;
  name: string;
  key_prefix: string;
  permissions: string[];
  status: string;
  created_at: string;
}

export default function IntegrationsPage() {
  const { data: session } = useSession();
  const [endpoints, setEndpoints] = useState<Endpoint[]>([]);
  const [apiKeys, setApiKeys] = useState<ApiKey[]>([]);
  const [logs, setLogs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<'endpoints' | 'api-keys' | 'logs'>('endpoints');
  const [search, setSearch] = useState('');

  const hotelId = (session?.user as any)?.hotel_id;

  const fetchData = async () => {
    if (!hotelId) return;
    try {
      const [epRes, keyRes, logRes] = await Promise.all([
        fetch(`/api/automation/integrations/endpoints?hotel_id=${hotelId}`),
        fetch(`/api/automation/integrations/api-keys?hotel_id=${hotelId}`),
        fetch(`/api/automation/integrations/logs?hotel_id=${hotelId}`),
      ]);
      const [epData, keyData, logData] = await Promise.all([epRes.json(), keyRes.json(), logRes.json()]);
      if (epData.success) setEndpoints(epData.endpoints);
      if (keyData.success) setApiKeys(keyData.keys);
      if (logData.success) setLogs(logData.logs);
    } catch (err) { console.error(err);
    } finally { setLoading(false); }
  };

  useEffect(() => { fetchData(); }, [hotelId]);

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight">Integration Center</h1>
          <p className="text-xs text-neutral-500 mt-1">Manage REST APIs, webhooks, OAuth connections, and API keys</p>
        </div>
        <button onClick={fetchData} className="rounded-xl p-2.5 border border-neutral-200 dark:border-neutral-800 hover:bg-neutral-50 dark:hover:bg-neutral-900"><RefreshCw className="h-4 w-4" /></button>
      </div>

      <div className="flex gap-4 border-b border-neutral-200 dark:border-neutral-800">
        {['endpoints', 'api-keys', 'logs'].map(t => (
          <button key={t} onClick={() => setTab(t as any)} className={`pb-3 px-1 text-xs font-bold tracking-wider border-b-2 transition-colors ${tab === t ? 'border-neutral-900 dark:border-white text-neutral-900 dark:text-white' : 'border-transparent text-neutral-400 hover:text-neutral-600'}`}>
            {t === 'endpoints' ? 'Endpoints' : t === 'api-keys' ? 'API Keys' : 'Integration Logs'}
          </button>
        ))}
      </div>

      {loading ? <div className="flex h-64 items-center justify-center"><Loader2 className="h-6 w-6 animate-spin text-neutral-400" /></div> : (
        <>
          {tab === 'endpoints' && (
            <div className="grid gap-3">
              {endpoints.map(ep => (
                <div key={ep.id} className="p-4 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 shadow-sm">
                  <div className="flex items-center justify-between">
                    <div className="space-y-1">
                      <div className="flex items-center gap-3">
                        <Globe className="h-4 w-4 text-neutral-400" />
                        <h3 className="font-bold text-sm">{ep.name}</h3>
                        <span className="text-[10px] font-mono uppercase text-neutral-400 bg-neutral-100 dark:bg-neutral-900 px-2 py-0.5 rounded">{ep.type}</span>
                        <StatusBadge variant={ep.status === 'active' ? 'success' : ep.status === 'error' ? 'error' : 'warning'}>{ep.status}</StatusBadge>
                        <StatusBadge variant={ep.health_status === 'healthy' ? 'success' : ep.health_status === 'degraded' ? 'warning' : ep.health_status === 'down' ? 'error' : 'neutral'}>{ep.health_status}</StatusBadge>
                      </div>
                      {ep.description && <p className="text-xs text-neutral-500">{ep.description}</p>}
                      {ep.base_url && <p className="text-[10px] text-neutral-400 font-mono">{ep.base_url}</p>}
                      {ep.provider && <p className="text-[10px] text-neutral-400">Provider: {ep.provider}</p>}
                    </div>
                  </div>
                </div>
              ))}
              {endpoints.length === 0 && <p className="text-sm text-neutral-400 text-center py-12">No integration endpoints configured</p>}
            </div>
          )}

          {tab === 'api-keys' && (
            <div className="grid gap-3">
              {apiKeys.map(key => (
                <div key={key.id} className="p-4 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 shadow-sm">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <Key className="h-4 w-4 text-neutral-400" />
                      <div>
                        <h3 className="font-bold text-sm">{key.name}</h3>
                        <div className="flex items-center gap-3 text-[10px] text-neutral-400 font-mono mt-1">
                          <span className="bg-neutral-100 dark:bg-neutral-900 px-2 py-0.5 rounded font-mono">{key.key_prefix}...{key.id.slice(-4)}</span>
                          <span>Permissions: {key.permissions?.join(', ') || 'read'}</span>
                        </div>
                      </div>
                    </div>
                    <StatusBadge variant={key.status === 'active' ? 'success' : 'error'}>{key.status}</StatusBadge>
                  </div>
                </div>
              ))}
              {apiKeys.length === 0 && <p className="text-sm text-neutral-400 text-center py-12">No API keys</p>}
            </div>
          )}

          {tab === 'logs' && (
            <div className="grid gap-3">
              {logs.slice(0, 100).map(log => (
                <div key={log.id} className="p-3 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 shadow-sm">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <Activity className="h-4 w-4 text-neutral-400" />
                      <div>
                        <span className="text-xs font-semibold">{log.request_method} {log.request_url}</span>
                        <p className="text-[10px] text-neutral-400 font-mono">{log.direction} | {log.duration_ms}ms</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <StatusBadge variant={log.status === 'success' ? 'success' : log.status === 'timeout' ? 'warning' : 'error'}>{log.status}</StatusBadge>
                      {log.response_status && <span className="text-[10px] font-mono text-neutral-400">{log.response_status}</span>}
                    </div>
                  </div>
                </div>
              ))}
              {logs.length === 0 && <p className="text-sm text-neutral-400 text-center py-12">No integration logs</p>}
            </div>
          )}
        </>
      )}
    </div>
  );
}
