'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { useSession } from 'next-auth/react';
import { Plane, Clock, CheckCircle2, XCircle, UserCheck, Plus, Car } from 'lucide-react';
import StatusBadge from '@/components/ui/StatusBadge';
import { PageHeader, StatsCards, LoadingSkeleton, EmptyState, SectionCard, SimpleModal, formatDateTime } from '@/components/operations/shared';

const STATUS_META: Record<string, { label: string; variant: 'success' | 'warning' | 'error' | 'info' | 'neutral' | 'brand' }> = {
  scheduled: { label: 'Scheduled', variant: 'info' },
  driver_assigned: { label: 'Driver Assigned', variant: 'brand' },
  en_route: { label: 'En Route', variant: 'warning' },
  guest_picked_up: { label: 'Picked Up', variant: 'info' },
  completed: { label: 'Completed', variant: 'success' },
  cancelled: { label: 'Cancelled', variant: 'error' },
  delayed: { label: 'Delayed', variant: 'error' },
};

export default function TransfersPage() {
  const { data: session } = useSession();
  const hotelId = (session?.user as any)?.hotel_id;
  const [transfers, setTransfers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [formData, setFormData] = useState({ transfer_type: 'pickup', flight_number: '', airline: '', arrival_time: '', passenger_count: '1', luggage_count: '1', special_requirements: '', notes: '' });

  const fetchTransfers = useCallback(async () => {
    if (!hotelId) return;
    setLoading(true);
    try {
      const res = await window.fetch(`/api/operations/transfers?hotel_id=${hotelId}`);
      const d = await res.json();
      if (d.success) setTransfers(d.data || []);
    } catch (err) { console.error(err); }
    finally { setLoading(false); }
  }, [hotelId]);

  useEffect(() => { fetchTransfers(); }, [fetchTransfers]);

  const handleCreate = async () => {
    try {
      await window.fetch('/api/operations/transfers', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ hotel_id: hotelId, ...formData, passenger_count: parseInt(formData.passenger_count), luggage_count: parseInt(formData.luggage_count) }) });
      setShowForm(false);
      setFormData({ transfer_type: 'pickup', flight_number: '', airline: '', arrival_time: '', passenger_count: '1', luggage_count: '1', special_requirements: '', notes: '' });
      fetchTransfers();
    } catch (err) { console.error(err); }
  };

  const scheduled = transfers.filter(t => t.status === 'scheduled');
  const active = transfers.filter(t => ['driver_assigned','en_route','guest_picked_up'].includes(t.status));
  const completed = transfers.filter(t => t.status === 'completed');

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <PageHeader title="Airport Transfers" description="Manage guest airport pickups and drops." onRefresh={fetchTransfers} onAdd={() => setShowForm(true)} addLabel="New Transfer" />

      <StatsCards cards={[
        { label: 'Scheduled', value: scheduled.length, icon: <Clock className="h-4 w-4" />, color: 'text-blue-600 dark:text-blue-400' },
        { label: 'Active', value: active.length, icon: <Plane className="h-4 w-4" />, color: 'text-amber-600 dark:text-amber-400' },
        { label: 'Completed', value: completed.length, icon: <CheckCircle2 className="h-4 w-4" />, color: 'text-emerald-600 dark:text-emerald-400' },
        { label: 'Total', value: transfers.length, icon: <Car className="h-4 w-4" />, color: 'text-indigo-600 dark:text-indigo-400' },
      ]} />

      {loading ? <LoadingSkeleton /> : transfers.length === 0 ? (
        <EmptyState icon={<Plane className="h-8 w-8" />} title="No transfers" description="Schedule an airport transfer for a guest." />
      ) : (
        <SectionCard title="Transfer Requests" icon={<Plane className="h-3.5 w-3.5" />}>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-neutral-200 dark:border-neutral-800 bg-neutral-50/50 dark:bg-neutral-900/30 text-neutral-400">
                  <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Type</th>
                  <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Flight</th>
                  <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Status</th>
                  <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Driver</th>
                  <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Vehicle</th>
                  <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Arrival</th>
                  <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Pax</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 dark:divide-neutral-900">
                {transfers.map(t => (
                  <tr key={t.id} className="hover:bg-neutral-50/50 dark:hover:bg-neutral-900/20 transition-colors">
                    <td className="px-4 py-3 capitalize font-semibold text-neutral-900 dark:text-white">{t.transfer_type}</td>
                    <td className="px-4 py-3"><div className="font-mono text-xs">{t.flight_number || '—'}</div><div className="text-[10px] text-neutral-400">{t.airline || ''}</div></td>
                    <td className="px-4 py-3"><StatusBadge variant={STATUS_META[t.status]?.variant || 'neutral'}>{STATUS_META[t.status]?.label || t.status}</StatusBadge></td>
                    <td className="px-4 py-3">{t.driver_name ? <span className="flex items-center gap-1"><UserCheck className="h-3 w-3" />{t.driver_name}</span> : '—'}</td>
                    <td className="px-4 py-3 text-neutral-500">{t.vehicle_name || '—'}</td>
                    <td className="px-4 py-3 text-neutral-400 font-mono text-[10px]">{t.arrival_time ? formatDateTime(t.arrival_time) : '—'}</td>
                    <td className="px-4 py-3 font-mono">{t.passenger_count}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </SectionCard>
      )}

      <SimpleModal open={showForm} onClose={() => setShowForm(false)} title="New Airport Transfer">
        <div className="space-y-3">
          <select value={formData.transfer_type} onChange={e => setFormData(f => ({ ...f, transfer_type: e.target.value }))} className="w-full bg-transparent border border-neutral-200 dark:border-neutral-800 rounded-lg text-sm px-3 py-2">
            <option value="pickup">Pickup</option>
            <option value="drop">Drop</option>
            <option value="taxi">Taxi</option>
            <option value="shuttle">Shuttle</option>
          </select>
          <input placeholder="Flight number" value={formData.flight_number} onChange={e => setFormData(f => ({ ...f, flight_number: e.target.value }))} className="w-full bg-transparent border border-neutral-200 dark:border-neutral-800 rounded-lg text-sm px-3 py-2" />
          <input placeholder="Airline" value={formData.airline} onChange={e => setFormData(f => ({ ...f, airline: e.target.value }))} className="w-full bg-transparent border border-neutral-200 dark:border-neutral-800 rounded-lg text-sm px-3 py-2" />
          <input type="datetime-local" value={formData.arrival_time} onChange={e => setFormData(f => ({ ...f, arrival_time: e.target.value }))} className="w-full bg-transparent border border-neutral-200 dark:border-neutral-800 rounded-lg text-sm px-3 py-2" />
          <div className="grid grid-cols-2 gap-2">
            <input type="number" placeholder="Passengers" value={formData.passenger_count} onChange={e => setFormData(f => ({ ...f, passenger_count: e.target.value }))} className="w-full bg-transparent border border-neutral-200 dark:border-neutral-800 rounded-lg text-sm px-3 py-2" />
            <input type="number" placeholder="Luggage" value={formData.luggage_count} onChange={e => setFormData(f => ({ ...f, luggage_count: e.target.value }))} className="w-full bg-transparent border border-neutral-200 dark:border-neutral-800 rounded-lg text-sm px-3 py-2" />
          </div>
          <textarea placeholder="Special requirements" value={formData.special_requirements} onChange={e => setFormData(f => ({ ...f, special_requirements: e.target.value }))} className="w-full bg-transparent border border-neutral-200 dark:border-neutral-800 rounded-lg text-sm px-3 py-2" rows={2} />
          <div className="flex justify-end gap-2 pt-2">
            <button onClick={() => setShowForm(false)} className="rounded-lg border border-neutral-200 dark:border-neutral-800 px-4 py-2 text-xs font-semibold">Cancel</button>
            <button onClick={handleCreate} className="rounded-lg bg-neutral-900 text-white dark:bg-white dark:text-neutral-950 px-4 py-2 text-xs font-bold">Create</button>
          </div>
        </div>
      </SimpleModal>
    </div>
  );
}