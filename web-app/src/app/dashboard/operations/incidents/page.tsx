'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { useSession } from 'next-auth/react';
import { AlertTriangle, Shield, Clock, CheckCircle2, UserCheck, Plus, Filter } from 'lucide-react';
import StatusBadge from '@/components/ui/StatusBadge';
import { PageHeader, StatsCards, LoadingSkeleton, EmptyState, SectionCard, SimpleModal, formatDateTime, formatDate } from '@/components/operations/shared';

const SEVERITY_META: Record<string, { label: string; variant: 'error' | 'warning' | 'info' | 'neutral' | 'success'; color: string }> = {
  emergency: { label: 'Emergency', variant: 'error', color: 'text-red-600' },
  critical: { label: 'Critical', variant: 'error', color: 'text-rose-600' },
  high: { label: 'High', variant: 'error', color: 'text-orange-600' },
  medium: { label: 'Medium', variant: 'warning', color: 'text-amber-600' },
  low: { label: 'Low', variant: 'success', color: 'text-emerald-600' },
};

const INCIDENT_TYPES = ['guest_complaint','security','medical','fire','noise','damage','emergency','theft','accident','other'];

export default function IncidentsPage() {
  const { data: session } = useSession();
  const hotelId = (session?.user as any)?.hotel_id;
  const [incidents, setIncidents] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [formData, setFormData] = useState({ incident_type: 'guest_complaint', severity: 'medium', title: '', description: '', location: '' });

  const fetchIncidents = useCallback(async () => {
    if (!hotelId) return;
    setLoading(true);
    try {
      const params = new URLSearchParams({ hotel_id: hotelId });
      if (filter) params.set('status', filter);
      const res = await window.fetch(`/api/operations/incidents?${params}`);
      const d = await res.json();
      if (d.success) setIncidents(d.data || []);
    } catch (err) { console.error(err); }
    finally { setLoading(false); }
  }, [hotelId, filter]);

  useEffect(() => { fetchIncidents(); }, [fetchIncidents]);

  const handleCreate = async () => {
    try {
      await window.fetch('/api/operations/incidents', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ hotel_id: hotelId, ...formData }) });
      setShowForm(false);
      setFormData({ incident_type: 'guest_complaint', severity: 'medium', title: '', description: '', location: '' });
      fetchIncidents();
    } catch (err) { console.error(err); }
  };

  const open = incidents.filter(i => i.status === 'reported' || i.status === 'assigned');
  const resolved = incidents.filter(i => i.status === 'resolved' || i.status === 'closed');
  const critical = incidents.filter(i => i.severity === 'emergency' || i.severity === 'critical');

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <PageHeader title="Incident Reporting" description="Report and track incidents across the property." onRefresh={fetchIncidents} onAdd={() => setShowForm(true)} addLabel="Report Incident" />

      <StatsCards cards={[
        { label: 'Open', value: open.length, icon: <AlertTriangle className="h-4 w-4" />, color: 'text-amber-600 dark:text-amber-400' },
        { label: 'Critical', value: critical.length, icon: <Shield className="h-4 w-4" />, color: 'text-rose-600 dark:text-rose-400' },
        { label: 'Resolved', value: resolved.length, icon: <CheckCircle2 className="h-4 w-4" />, color: 'text-emerald-600 dark:text-emerald-400' },
        { label: 'Total', value: incidents.length, icon: <Clock className="h-4 w-4" />, color: 'text-indigo-600 dark:text-indigo-400' },
      ]} />

      <div className="flex gap-2 flex-wrap">
        {['','reported','assigned','investigated','resolved','closed'].map(s => (
          <button key={s} onClick={() => setFilter(s)} className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${filter === s ? 'bg-neutral-900 text-white dark:bg-white dark:text-neutral-950' : 'border border-neutral-200 dark:border-neutral-800 hover:bg-neutral-50'}`}>
            {s ? s.charAt(0).toUpperCase() + s.slice(1) : 'All'}
          </button>
        ))}
      </div>

      {loading ? <LoadingSkeleton /> : incidents.length === 0 ? (
        <EmptyState icon={<Shield className="h-8 w-8" />} title="No incidents reported" />
      ) : (
        <SectionCard title="Incident Reports" icon={<AlertTriangle className="h-3.5 w-3.5" />}>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-neutral-200 dark:border-neutral-800 bg-neutral-50/50 dark:bg-neutral-900/30 text-neutral-400">
                  <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Title</th>
                  <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Type</th>
                  <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Severity</th>
                  <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Status</th>
                  <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Location</th>
                  <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Reported By</th>
                  <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 dark:divide-neutral-900">
                {incidents.map(inc => {
                  const sMeta = SEVERITY_META[inc.severity];
                  return (
                    <tr key={inc.id} className="hover:bg-neutral-50/50 dark:hover:bg-neutral-900/20 transition-colors">
                      <td className="px-4 py-3"><div className="font-semibold text-neutral-900 dark:text-white text-xs">{inc.title}</div></td>
                      <td className="px-4 py-3 capitalize text-neutral-500">{inc.incident_type?.replace('_', ' ')}</td>
                      <td className="px-4 py-3"><span className={`font-semibold text-[11px] ${sMeta?.color}`}>{sMeta?.label || inc.severity}</span></td>
                      <td className="px-4 py-3"><StatusBadge variant={inc.status === 'resolved' || inc.status === 'closed' ? 'success' : inc.status === 'investigated' ? 'info' : 'warning'}>{inc.status}</StatusBadge></td>
                      <td className="px-4 py-3 text-neutral-500">{inc.location || '—'}</td>
                      <td className="px-4 py-3">{inc.reported_by_name || '—'}</td>
                      <td className="px-4 py-3 text-neutral-400 font-mono text-[10px]">{formatDate(inc.created_at)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </SectionCard>
      )}

      <SimpleModal open={showForm} onClose={() => setShowForm(false)} title="Report Incident">
        <div className="space-y-3">
          <input placeholder="Title *" value={formData.title} onChange={e => setFormData(f => ({ ...f, title: e.target.value }))} className="w-full bg-transparent border border-neutral-200 dark:border-neutral-800 rounded-lg text-sm px-3 py-2" />
          <select value={formData.incident_type} onChange={e => setFormData(f => ({ ...f, incident_type: e.target.value }))} className="w-full bg-transparent border border-neutral-200 dark:border-neutral-800 rounded-lg text-sm px-3 py-2">
            {INCIDENT_TYPES.map(t => <option key={t} value={t} className="capitalize">{t.replace('_', ' ')}</option>)}
          </select>
          <select value={formData.severity} onChange={e => setFormData(f => ({ ...f, severity: e.target.value }))} className="w-full bg-transparent border border-neutral-200 dark:border-neutral-800 rounded-lg text-sm px-3 py-2">
            <option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option><option value="critical">Critical</option><option value="emergency">Emergency</option>
          </select>
          <textarea placeholder="Description" value={formData.description} onChange={e => setFormData(f => ({ ...f, description: e.target.value }))} className="w-full bg-transparent border border-neutral-200 dark:border-neutral-800 rounded-lg text-sm px-3 py-2" rows={3} />
          <input placeholder="Location" value={formData.location} onChange={e => setFormData(f => ({ ...f, location: e.target.value }))} className="w-full bg-transparent border border-neutral-200 dark:border-neutral-800 rounded-lg text-sm px-3 py-2" />
          <div className="flex justify-end gap-2 pt-2">
            <button onClick={() => setShowForm(false)} className="rounded-lg border border-neutral-200 dark:border-neutral-800 px-4 py-2 text-xs font-semibold">Cancel</button>
            <button onClick={handleCreate} disabled={!formData.title} className="rounded-lg bg-neutral-900 text-white dark:bg-white dark:text-neutral-950 px-4 py-2 text-xs font-bold disabled:opacity-40">Report</button>
          </div>
        </div>
      </SimpleModal>
    </div>
  );
}