'use client';

import React, { useState, useEffect } from 'react';
import {
  RefreshCw,
  Clock,
  Bell,
  BellRing,
  CheckCircle2,
  AlertTriangle,
  Info,
  AlertCircle,
  Loader2,
  Plus,
  X,
} from 'lucide-react';

interface AlertItem {
  id: string;
  title: string;
  message: string | null;
  severity: string;
  category: string;
  source: string | null;
  acknowledged: boolean;
  acknowledged_by: string | null;
  acknowledged_at: string | null;
  resolved: boolean;
  resolved_at: string | null;
  metadata: any;
  created_at: string;
}

interface AlertCounts {
  info: number;
  warning: number;
  error: number;
  critical: number;
  active: number;
  total: number;
}

export default function AlertsSystem() {
  const [alerts, setAlerts] = useState<AlertItem[]>([]);
  const [counts, setCounts] = useState<AlertCounts | null>(null);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [lastRefreshed, setLastRefreshed] = useState<Date>(new Date());
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [createForm, setCreateForm] = useState({
    title: '',
    message: '',
    severity: 'warning',
    category: 'system',
    source: 'manual',
  });

  const fetchAlerts = async () => {
    try {
      const res = await fetch('/api/super-admin/alerts?acknowledged=false&resolved=false&limit=100');
      if (!res.ok) throw new Error('Failed to fetch alerts');
      const data = await res.json();
      setAlerts(data.alerts);
      setCounts(data.counts);
      setLastRefreshed(new Date());
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAlerts();
    const interval = setInterval(fetchAlerts, 15000);
    return () => clearInterval(interval);
  }, []);

  const handleAction = async (action: string, alertId: string) => {
    setActionLoading(alertId);
    try {
      const res = await fetch('/api/super-admin/alerts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, alertId }),
      });
      if (!res.ok) throw new Error('Action failed');
      fetchAlerts();
    } catch (err) {
      console.error(err);
    } finally {
      setActionLoading(null);
    }
  };

  const handleCreate = async () => {
    if (!createForm.title) return;
    setActionLoading('create');
    try {
      const res = await fetch('/api/super-admin/alerts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'create-alert', ...createForm }),
      });
      if (!res.ok) throw new Error('Create failed');
      setShowCreateModal(false);
      setCreateForm({ title: '', message: '', severity: 'warning', category: 'system', source: 'manual' });
      fetchAlerts();
    } catch (err) {
      console.error(err);
    } finally {
      setActionLoading(null);
    }
  };

  const severityBadge = (s: string) => {
    const map: Record<string, string> = {
      info: 'bg-blue-100 text-blue-800 dark:bg-blue-950/40 dark:text-blue-400',
      warning: 'bg-amber-100 text-amber-800 dark:bg-amber-950/40 dark:text-amber-400',
      error: 'bg-rose-100 text-rose-800 dark:bg-rose-950/40 dark:text-rose-400',
      critical: 'bg-purple-100 text-purple-800 dark:bg-purple-950/40 dark:text-purple-400',
    };
    return map[s] || 'bg-neutral-100 text-neutral-600';
  };

  const categoryIcon = (cat: string) => {
    const map: Record<string, string> = {
      payment: 'bg-emerald-100 dark:bg-emerald-950/40',
      worker: 'bg-slate-100 dark:bg-slate-950/40',
      database: 'bg-blue-100 dark:bg-blue-950/40',
      ai: 'bg-cyan-100 dark:bg-cyan-950/40',
      whatsapp: 'bg-teal-100 dark:bg-teal-950/40',
      ota: 'bg-orange-100 dark:bg-orange-950/40',
      storage: 'bg-yellow-100 dark:bg-yellow-950/40',
      security: 'bg-rose-100 dark:bg-rose-950/40',
      system: 'bg-neutral-100 dark:bg-neutral-800',
    };
    return map[cat] || 'bg-neutral-100';
  };

  return (
    <div className="space-y-8 max-w-7xl mx-auto">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <div className="flex items-center gap-3">
            <h2 className="text-2xl font-bold tracking-tight">Alerts System</h2>
            {counts && counts.active > 0 && (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-rose-100 dark:bg-rose-950/40 text-rose-700 dark:text-rose-400 text-xs font-bold">
                <BellRing className="h-3 w-3" />
                {counts.active} active
              </span>
            )}
          </div>
          <p className="text-sm text-neutral-500 dark:text-neutral-400">
            System-wide alerts for infrastructure, payments, AI, and more.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <button
            onClick={() => setShowCreateModal(true)}
            className="flex items-center gap-2 border border-neutral-200 dark:border-neutral-800 rounded-xl px-4 py-2 text-sm font-semibold hover:bg-neutral-50 transition-all"
          >
            <Plus className="h-4 w-4" />
            Create Alert
          </button>
          <span className="flex items-center gap-1.5 text-xs text-neutral-400 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 px-3 py-1.5 rounded-lg shadow-2xs font-medium">
            <Clock className="h-3.5 w-3.5" />
            Updated {lastRefreshed.toLocaleTimeString()}
          </span>
          <button
            onClick={fetchAlerts}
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
      ) : counts ? (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
            {[
              { label: 'Info', val: counts.info, color: 'text-blue-600 dark:text-blue-400', icon: Info },
              { label: 'Warning', val: counts.warning, color: 'text-amber-600 dark:text-amber-400', icon: AlertTriangle },
              { label: 'Error', val: counts.error, color: 'text-rose-600 dark:text-rose-400', icon: AlertCircle },
              { label: 'Critical', val: counts.critical, color: 'text-purple-600 dark:text-purple-400', icon: BellRing },
              { label: 'Active Alerts', val: counts.active, color: 'text-rose-700 dark:text-rose-300', icon: Bell },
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
            <h3 className="text-sm font-bold uppercase tracking-wider text-neutral-400">
              Active Alerts {alerts.length > 0 && `(${alerts.length})`}
            </h3>

            <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl overflow-hidden shadow-2xs">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-neutral-100 dark:border-neutral-800 bg-neutral-50/50 dark:bg-neutral-900/50 text-xs font-bold text-neutral-500 uppercase">
                      <th className="px-6 py-4">Title</th>
                      <th className="px-6 py-4">Severity</th>
                      <th className="px-6 py-4">Category</th>
                      <th className="px-6 py-4">Source</th>
                      <th className="px-6 py-4">Created</th>
                      <th className="px-6 py-4">Acknowledged</th>
                      <th className="px-6 py-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800/80 text-sm">
                    {alerts.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="text-center py-10 text-neutral-400">No active alerts. All clear!</td>
                      </tr>
                    ) : (
                      alerts.map((alert) => (
                        <tr key={alert.id} className="hover:bg-neutral-50/40 dark:hover:bg-neutral-850/40 transition-colors">
                          <td className="px-6 py-4">
                            <div className="flex items-center gap-2">
                              <span className={`w-2 h-2 rounded-full ${alert.severity === 'critical' ? 'bg-purple-500' : alert.severity === 'error' ? 'bg-rose-500' : alert.severity === 'warning' ? 'bg-amber-500' : 'bg-blue-500'}`} />
                              <span className="font-semibold text-neutral-900 dark:text-white">{alert.title}</span>
                            </div>
                            {alert.message && (
                              <p className="text-xs text-neutral-400 mt-0.5 ml-4 truncate max-w-[300px]">{alert.message}</p>
                            )}
                          </td>
                          <td className="px-6 py-4">
                            <span className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold uppercase ${severityBadge(alert.severity)}`}>
                              {alert.severity}
                            </span>
                          </td>
                          <td className="px-6 py-4">
                            <span className={`inline-block px-2 py-0.5 rounded text-[10px] font-semibold ${categoryIcon(alert.category)}`}>
                              {alert.category}
                            </span>
                          </td>
                          <td className="px-6 py-4 text-xs font-mono text-neutral-500">{alert.source || '-'}</td>
                          <td className="px-6 py-4 text-xs text-neutral-400 font-mono">
                            {new Date(alert.created_at).toLocaleString()}
                          </td>
                          <td className="px-6 py-4">
                            {alert.acknowledged ? (
                              <span className="inline-flex items-center gap-1 text-xs text-green-600">
                                <CheckCircle2 className="h-3.5 w-3.5" /> Yes
                              </span>
                            ) : (
                              <span className="text-xs text-neutral-400">No</span>
                            )}
                          </td>
                          <td className="px-6 py-4 text-right">
                            <div className="flex items-center justify-end gap-1.5">
                              {!alert.acknowledged && (
                                <button
                                  onClick={() => handleAction('acknowledge-alert', alert.id)}
                                  disabled={actionLoading === alert.id}
                                  className="p-1.5 rounded-lg text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/40 disabled:opacity-40"
                                  title="Acknowledge"
                                >
                                  <Bell className="h-3.5 w-3.5" />
                                </button>
                              )}
                              {!alert.resolved && (
                                <button
                                  onClick={() => handleAction('resolve-alert', alert.id)}
                                  disabled={actionLoading === alert.id}
                                  className="p-1.5 rounded-lg text-green-600 hover:bg-green-50 dark:hover:bg-green-950/40 disabled:opacity-40"
                                  title="Resolve"
                                >
                                  <CheckCircle2 className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </section>
        </>
      ) : null}

      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-neutral-950/60 backdrop-blur-xs p-4">
          <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl max-w-md w-full p-6 shadow-2xl space-y-6">
            <div className="flex items-center justify-between border-b border-neutral-100 dark:border-neutral-800 pb-4">
              <h3 className="text-lg font-bold">Create System Alert</h3>
              <button onClick={() => setShowCreateModal(false)} className="text-neutral-400"><X className="h-5 w-5" /></button>
            </div>
            <div className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-neutral-400 block">Title *</label>
                <input
                  type="text"
                  value={createForm.title}
                  onChange={(e) => setCreateForm(f => ({ ...f, title: e.target.value }))}
                  placeholder="Alert title"
                  className="w-full px-3 py-2 border border-neutral-200 dark:border-neutral-800 rounded-xl bg-neutral-50 dark:bg-neutral-950 text-sm"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-neutral-400 block">Message</label>
                <textarea
                  value={createForm.message}
                  onChange={(e) => setCreateForm(f => ({ ...f, message: e.target.value }))}
                  placeholder="Alert description"
                  rows={3}
                  className="w-full px-3 py-2 border border-neutral-200 dark:border-neutral-800 rounded-xl bg-neutral-50 dark:bg-neutral-950 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-neutral-400 block">Severity</label>
                  <select
                    value={createForm.severity}
                    onChange={(e) => setCreateForm(f => ({ ...f, severity: e.target.value }))}
                    className="w-full border border-neutral-200 dark:border-neutral-800 rounded-xl p-2.5 text-sm bg-neutral-50 dark:bg-neutral-950"
                  >
                    <option value="info">Info</option>
                    <option value="warning">Warning</option>
                    <option value="error">Error</option>
                    <option value="critical">Critical</option>
                  </select>
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-neutral-400 block">Category</label>
                  <select
                    value={createForm.category}
                    onChange={(e) => setCreateForm(f => ({ ...f, category: e.target.value }))}
                    className="w-full border border-neutral-200 dark:border-neutral-800 rounded-xl p-2.5 text-sm bg-neutral-50 dark:bg-neutral-950"
                  >
                    <option value="payment">Payment</option>
                    <option value="worker">Worker</option>
                    <option value="database">Database</option>
                    <option value="ai">AI</option>
                    <option value="whatsapp">WhatsApp</option>
                    <option value="ota">OTA</option>
                    <option value="storage">Storage</option>
                    <option value="security">Security</option>
                    <option value="system">System</option>
                  </select>
                </div>
              </div>
            </div>
            <div className="flex justify-end gap-3 border-t border-neutral-100 dark:border-neutral-800 pt-4">
              <button onClick={() => setShowCreateModal(false)} className="border border-neutral-200 dark:border-neutral-800 rounded-xl px-4 py-2 text-sm font-semibold">Cancel</button>
              <button
                onClick={handleCreate}
                disabled={!createForm.title || actionLoading === 'create'}
                className="bg-neutral-950 dark:bg-white text-white dark:text-neutral-950 rounded-xl px-4.5 py-2 text-sm font-semibold hover:opacity-90 disabled:opacity-50"
              >
                Create Alert
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
