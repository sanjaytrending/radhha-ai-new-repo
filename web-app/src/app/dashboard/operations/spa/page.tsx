'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { useSession } from 'next-auth/react';
import { Sparkles, Clock, CheckCircle2, XCircle, Users, Plus, Calendar } from 'lucide-react';
import StatusBadge from '@/components/ui/StatusBadge';
import { PageHeader, StatsCards, LoadingSkeleton, EmptyState, SectionCard, SimpleModal, formatDate, formatTime } from '@/components/operations/shared';

export default function SpaPage() {
  const { data: session } = useSession();
  const hotelId = (session?.user as any)?.hotel_id;
  const [appointments, setAppointments] = useState<any[]>([]);
  const [treatments, setTreatments] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [formData, setFormData] = useState({ treatment_id: '', appointment_date: '', appointment_time: '', room_number: '', notes: '' });

  const fetchSpa = useCallback(async () => {
    if (!hotelId) return;
    setLoading(true);
    try {
      const [aRes, tRes] = await Promise.all([
        window.fetch(`/api/operations/spa/appointments?hotel_id=${hotelId}`),
        window.fetch(`/api/operations/spa/treatments?hotel_id=${hotelId}`),
      ]);
      const a = await aRes.json(); const t = await tRes.json();
      if (a.success) setAppointments(a.data || []);
      if (t.success) setTreatments(t.data || []);
    } catch (err) { console.error(err); }
    finally { setLoading(false); }
  }, [hotelId]);

  useEffect(() => { fetchSpa(); }, [fetchSpa]);

  const handleCreate = async () => {
    const treatment = treatments.find(t => t.id === formData.treatment_id);
    try {
      await window.fetch('/api/operations/spa/appointments', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ hotel_id: hotelId, ...formData, duration_minutes: treatment?.duration_minutes || 60, total_amount: treatment?.price || 0 }) });
      setShowForm(false);
      setFormData({ treatment_id: '', appointment_date: '', appointment_time: '', room_number: '', notes: '' });
      fetchSpa();
    } catch (err) { console.error(err); }
  };

  const today = appointments.filter(a => a.appointment_date === new Date().toISOString().split('T')[0]);
  const completed = appointments.filter(a => a.status === 'completed');

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <PageHeader title="Spa & Wellness" description="Manage spa treatments, appointments, and memberships." onRefresh={fetchSpa} onAdd={() => setShowForm(true)} addLabel="New Appointment" />

      <StatsCards cards={[
        { label: "Today's Appointments", value: today.length, icon: <Calendar className="h-4 w-4" />, color: 'text-indigo-600 dark:text-indigo-400' },
        { label: 'Treatments', value: treatments.length, icon: <Sparkles className="h-4 w-4" />, color: 'text-pink-600 dark:text-pink-400' },
        { label: 'Completed', value: completed.length, icon: <CheckCircle2 className="h-4 w-4" />, color: 'text-emerald-600 dark:text-emerald-400' },
        { label: 'Total', value: appointments.length, icon: <Users className="h-4 w-4" />, color: 'text-blue-600 dark:text-blue-400' },
      ]} />

      {loading ? <LoadingSkeleton /> : (
        <SectionCard title="Spa Appointments" icon={<Calendar className="h-3.5 w-3.5" />}>
          {appointments.length === 0 ? (
            <EmptyState icon={<Sparkles className="h-8 w-8" />} title="No appointments" />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead><tr className="border-b border-neutral-200 dark:border-neutral-800 bg-neutral-50/50 dark:bg-neutral-900/30 text-neutral-400">
                  <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Treatment</th>
                  <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Guest</th>
                  <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Date</th>
                  <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Time</th>
                  <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Therapist</th>
                  <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Status</th>
                  <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Amount</th>
                </tr></thead>
                <tbody className="divide-y divide-neutral-100 dark:divide-neutral-900">
                  {appointments.map(a => (
                    <tr key={a.id} className="hover:bg-neutral-50/50 dark:hover:bg-neutral-900/20 transition-colors">
                      <td className="px-4 py-3 font-semibold text-neutral-900 dark:text-white">{a.treatment_name || '—'}</td>
                      <td className="px-4 py-3">{a.guest_name || '—'}</td>
                      <td className="px-4 py-3 text-neutral-500">{a.appointment_date}</td>
                      <td className="px-4 py-3 font-mono">{a.appointment_time?.slice(0,5)}</td>
                      <td className="px-4 py-3">{a.therapist_name || '—'}</td>
                      <td className="px-4 py-3"><StatusBadge variant={a.status === 'completed' ? 'success' : a.status === 'cancelled' ? 'error' : a.status === 'confirmed' ? 'info' : 'warning'}>{a.status}</StatusBadge></td>
                      <td className="px-4 py-3 font-semibold">₹{Number(a.total_amount).toFixed(2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </SectionCard>
      )}

      <SimpleModal open={showForm} onClose={() => setShowForm(false)} title="New Spa Appointment">
        <div className="space-y-3">
          <select value={formData.treatment_id} onChange={e => setFormData(f => ({ ...f, treatment_id: e.target.value }))} className="w-full bg-transparent border border-neutral-200 dark:border-neutral-800 rounded-lg text-sm px-3 py-2">
            <option value="">Select treatment…</option>
            {treatments.map(t => <option key={t.id} value={t.id}>{t.name} (₹{Number(t.price).toFixed(2)})</option>)}
          </select>
          <input type="date" value={formData.appointment_date} onChange={e => setFormData(f => ({ ...f, appointment_date: e.target.value }))} className="w-full bg-transparent border border-neutral-200 dark:border-neutral-800 rounded-lg text-sm px-3 py-2" />
          <input type="time" value={formData.appointment_time} onChange={e => setFormData(f => ({ ...f, appointment_time: e.target.value }))} className="w-full bg-transparent border border-neutral-200 dark:border-neutral-800 rounded-lg text-sm px-3 py-2" />
          <input placeholder="Room number" value={formData.room_number} onChange={e => setFormData(f => ({ ...f, room_number: e.target.value }))} className="w-full bg-transparent border border-neutral-200 dark:border-neutral-800 rounded-lg text-sm px-3 py-2" />
          <textarea placeholder="Notes" value={formData.notes} onChange={e => setFormData(f => ({ ...f, notes: e.target.value }))} className="w-full bg-transparent border border-neutral-200 dark:border-neutral-800 rounded-lg text-sm px-3 py-2" rows={2} />
          <div className="flex justify-end gap-2 pt-2">
            <button onClick={() => setShowForm(false)} className="rounded-lg border border-neutral-200 dark:border-neutral-800 px-4 py-2 text-xs font-semibold">Cancel</button>
            <button onClick={handleCreate} disabled={!formData.treatment_id || !formData.appointment_date || !formData.appointment_time} className="rounded-lg bg-neutral-900 text-white dark:bg-white dark:text-neutral-950 px-4 py-2 text-xs font-bold disabled:opacity-40">Create</button>
          </div>
        </div>
      </SimpleModal>
    </div>
  );
}
