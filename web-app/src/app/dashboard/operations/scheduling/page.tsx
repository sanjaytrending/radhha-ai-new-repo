'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { useSession } from 'next-auth/react';
import { Calendar, Clock, CheckCircle2, XCircle, UserCheck, Plus, Users } from 'lucide-react';
import StatusBadge from '@/components/ui/StatusBadge';
import { PageHeader, StatsCards, LoadingSkeleton, EmptyState, SectionCard, SimpleModal, formatDate } from '@/components/operations/shared';

export default function SchedulingPage() {
  const { data: session } = useSession();
  const hotelId = (session?.user as any)?.hotel_id;
  const [shifts, setShifts] = useState<any[]>([]);
  const [leave, setLeave] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'shifts' | 'leave'>('shifts');
  const [showForm, setShowForm] = useState(false);
  const [formData, setFormData] = useState({ user_id: '', shift_date: '', start_time: '', end_time: '', notes: '' });

  const fetchScheduling = useCallback(async () => {
    if (!hotelId) return;
    setLoading(true);
    try {
      const today = new Date().toISOString().split('T')[0];
      const [sRes, lRes] = await Promise.all([
        window.fetch(`/api/operations/shifts?hotel_id=${hotelId}&date=${today}`),
        window.fetch(`/api/operations/leave?hotel_id=${hotelId}`),
      ]);
      const s = await sRes.json(); const l = await lRes.json();
      if (s.success) setShifts(s.data || []);
      if (l.success) setLeave(l.data || []);
    } catch (err) { console.error(err); }
    finally { setLoading(false); }
  }, [hotelId]);

  useEffect(() => { fetchScheduling(); }, [fetchScheduling]);

  const handleCreate = async () => {
    try {
      await window.fetch('/api/operations/shifts', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ hotel_id: hotelId, ...formData }) });
      setShowForm(false);
      setFormData({ user_id: '', shift_date: '', start_time: '', end_time: '', notes: '' });
      fetchScheduling();
    } catch (err) { console.error(err); }
  };

  const clockedIn = shifts.filter(s => s.status === 'clocked_in');
  const activeShifts = shifts.filter(s => s.status === 'scheduled');
  const pendingLeave = leave.filter(l => l.status === 'pending');

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <PageHeader title="Staff Scheduling" description="Manage staff shifts, schedules, and leave requests." onRefresh={fetchScheduling} onAdd={() => setShowForm(true)} addLabel="Add Shift" />

      <StatsCards cards={[
        { label: 'Clocked In', value: clockedIn.length, icon: <Clock className="h-4 w-4" />, color: 'text-emerald-600 dark:text-emerald-400' },
        { label: 'Scheduled Today', value: activeShifts.length, icon: <Calendar className="h-4 w-4" />, color: 'text-blue-600 dark:text-blue-400' },
        { label: 'Pending Leave', value: pendingLeave.length, icon: <Users className="h-4 w-4" />, color: 'text-amber-600 dark:text-amber-400' },
        { label: 'Total Leave', value: leave.length, icon: <XCircle className="h-4 w-4" />, color: 'text-indigo-600 dark:text-indigo-400' },
      ]} />

      <div className="border-b border-neutral-200 dark:border-neutral-800">
        <nav className="flex space-x-6">
          {[
            { id: 'shifts' as const, label: 'Today\'s Shifts', icon: <Clock className="h-4 w-4" /> },
            { id: 'leave' as const, label: 'Leave Requests', icon: <Users className="h-4 w-4" /> },
          ].map(tab => (
            <button key={tab.id} onClick={() => setActiveTab(tab.id)}
              className={`pb-3 px-1 text-xs font-bold tracking-wider transition-all duration-200 border-b-2 flex items-center gap-2 ${activeTab === tab.id ? 'border-neutral-900 dark:border-white text-neutral-900 dark:text-white' : 'border-transparent text-neutral-400'}`}>
              {tab.icon} {tab.label}
            </button>
          ))}
        </nav>
      </div>

      {activeTab === 'shifts' && (
        loading ? <LoadingSkeleton /> : shifts.length === 0 ? (
          <EmptyState icon={<Calendar className="h-8 w-8" />} title="No shifts today" />
        ) : (
          <SectionCard title="Today's Shifts" icon={<Clock className="h-3.5 w-3.5" />}>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead><tr className="border-b border-neutral-200 dark:border-neutral-800 bg-neutral-50/50 dark:bg-neutral-900/30 text-neutral-400">
                  <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Staff</th>
                  <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Template</th>
                  <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Time</th>
                  <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Status</th>
                  <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Clock In</th>
                  <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Clock Out</th>
                </tr></thead>
                <tbody className="divide-y divide-neutral-100 dark:divide-neutral-900">
                  {shifts.map(s => (
                    <tr key={s.id}>
                      <td className="px-4 py-3 font-semibold text-neutral-900 dark:text-white">{s.user_name}</td>
                      <td className="px-4 py-3 text-neutral-500">{s.template_name || '—'}</td>
                      <td className="px-4 py-3 font-mono">{s.start_time?.slice(0,5)} - {s.end_time?.slice(0,5)}</td>
                      <td className="px-4 py-3"><StatusBadge variant={s.status === 'clocked_in' ? 'success' : s.status === 'clocked_out' ? 'neutral' : s.status === 'absent' ? 'error' : 'info'}>{s.status}</StatusBadge></td>
                      <td className="px-4 py-3 text-neutral-400 text-[10px]">{s.clock_in_time ? formatDate(s.clock_in_time) : '—'}</td>
                      <td className="px-4 py-3 text-neutral-400 text-[10px]">{s.clock_out_time ? formatDate(s.clock_out_time) : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </SectionCard>
        )
      )}

      {activeTab === 'leave' && (
        <SectionCard title="Leave Requests" icon={<Users className="h-3.5 w-3.5" />}>
          {loading ? <LoadingSkeleton /> : leave.length === 0 ? (
            <EmptyState icon={<Users className="h-8 w-8" />} title="No leave requests" />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead><tr className="border-b border-neutral-200 dark:border-neutral-800 bg-neutral-50/50 dark:bg-neutral-900/30 text-neutral-400">
                  <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Staff</th>
                  <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Type</th>
                  <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">From</th>
                  <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">To</th>
                  <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Status</th>
                  <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Approved By</th>
                </tr></thead>
                <tbody className="divide-y divide-neutral-100 dark:divide-neutral-900">
                  {leave.map(l => (
                    <tr key={l.id}>
                      <td className="px-4 py-3 font-semibold text-neutral-900 dark:text-white">{l.user_name}</td>
                      <td className="px-4 py-3 capitalize">{l.leave_type}</td>
                      <td className="px-4 py-3 text-neutral-500">{l.start_date}</td>
                      <td className="px-4 py-3 text-neutral-500">{l.end_date}</td>
                      <td className="px-4 py-3"><StatusBadge variant={l.status === 'approved' ? 'success' : l.status === 'rejected' ? 'error' : 'warning'}>{l.status}</StatusBadge></td>
                      <td className="px-4 py-3">{l.approved_by_name || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </SectionCard>
      )}

      <SimpleModal open={showForm} onClose={() => setShowForm(false)} title="Add Shift">
        <div className="space-y-3">
          <input type="date" value={formData.shift_date} onChange={e => setFormData(f => ({ ...f, shift_date: e.target.value }))} className="w-full bg-transparent border border-neutral-200 dark:border-neutral-800 rounded-lg text-sm px-3 py-2" />
          <div className="grid grid-cols-2 gap-2">
            <input type="time" value={formData.start_time} onChange={e => setFormData(f => ({ ...f, start_time: e.target.value }))} className="w-full bg-transparent border border-neutral-200 dark:border-neutral-800 rounded-lg text-sm px-3 py-2" />
            <input type="time" value={formData.end_time} onChange={e => setFormData(f => ({ ...f, end_time: e.target.value }))} className="w-full bg-transparent border border-neutral-200 dark:border-neutral-800 rounded-lg text-sm px-3 py-2" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button onClick={() => setShowForm(false)} className="rounded-lg border border-neutral-200 dark:border-neutral-800 px-4 py-2 text-xs font-semibold">Cancel</button>
            <button onClick={handleCreate} disabled={!formData.shift_date || !formData.start_time || !formData.end_time} className="rounded-lg bg-neutral-900 text-white dark:bg-white dark:text-neutral-950 px-4 py-2 text-xs font-bold disabled:opacity-40">Add</button>
          </div>
        </div>
      </SimpleModal>
    </div>
  );
}