'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { useSession } from 'next-auth/react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Shirt, CheckCircle2, XCircle, Clock, UserCheck, Loader2,
  RefreshCw, AlertTriangle, Package, ShoppingBag, Plus
} from 'lucide-react';
import StatusBadge from '@/components/ui/StatusBadge';
import { PageHeader, StatsCards, LoadingSkeleton, EmptyState, SectionCard, SimpleModal, formatDate, getInitials, avatarColor } from '@/components/operations/shared';

const STATUS_META: Record<string, { label: string; variant: 'success' | 'warning' | 'error' | 'info' | 'neutral' | 'brand'; }> = {
  pending: { label: 'Pending', variant: 'warning' },
  collected: { label: 'Collected', variant: 'info' },
  in_laundry: { label: 'In Laundry', variant: 'info' },
  drying: { label: 'Drying', variant: 'brand' },
  ironing: { label: 'Ironing', variant: 'brand' },
  packed: { label: 'Packed', variant: 'neutral' },
  delivered: { label: 'Delivered', variant: 'success' },
  cancelled: { label: 'Cancelled', variant: 'error' },
};

export default function LaundryPage() {
  const { data: session } = useSession();
  const hotelId = (session?.user as any)?.hotel_id;
  const [requests, setRequests] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [formData, setFormData] = useState({ request_type: 'guest_laundry', service_type: 'wash', items: '', special_instructions: '', pickup_location: '', delivery_location: '', notes: '' });

  const fetchLaundry = useCallback(async () => {
    if (!hotelId) return;
    setLoading(true);
    try {
      const res = await window.fetch(`/api/operations/laundry?hotel_id=${hotelId}`);
      const d = await res.json();
      if (d.success) setRequests(d.data || []);
    } catch (err) { console.error(err); }
    finally { setLoading(false); }
  }, [hotelId]);

  useEffect(() => { fetchLaundry(); }, [fetchLaundry]);

  const handleCreate = async () => {
    try {
      await window.fetch('/api/operations/laundry', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ hotel_id: hotelId, ...formData, total_items: formData.items.split(',').length, items: formData.items.split(',').map((i: string) => ({ name: i.trim() })) }),
      });
      setShowForm(false);
      setFormData({ request_type: 'guest_laundry', service_type: 'wash', items: '', special_instructions: '', pickup_location: '', delivery_location: '', notes: '' });
      fetchLaundry();
    } catch (err) { console.error(err); }
  };

  const pending = requests.filter(r => r.status === 'pending' || r.status === 'collected');
  const delivered = requests.filter(r => r.status === 'delivered');
  const inProgress = requests.filter(r => ['in_laundry','drying','ironing','packed'].includes(r.status));

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <PageHeader title="Laundry Management" description="Track guest laundry, hotel linen, and uniform washing." onRefresh={fetchLaundry} onAdd={() => setShowForm(true)} addLabel="New Request" />

      <StatsCards cards={[
        { label: 'Pending', value: pending.length, icon: <Clock className="h-4 w-4" />, color: 'text-amber-600 dark:text-amber-400' },
        { label: 'In Progress', value: inProgress.length, icon: <Shirt className="h-4 w-4" />, color: 'text-blue-600 dark:text-blue-400' },
        { label: 'Delivered', value: delivered.length, icon: <CheckCircle2 className="h-4 w-4" />, color: 'text-emerald-600 dark:text-emerald-400' },
        { label: 'Total', value: requests.length, icon: <ShoppingBag className="h-4 w-4" />, color: 'text-indigo-600 dark:text-indigo-400' },
      ]} />

      {loading ? <LoadingSkeleton /> : requests.length === 0 ? (
        <EmptyState icon={<Shirt className="h-8 w-8" />} title="No laundry requests" description="Create a new laundry request to get started." />
      ) : (
        <SectionCard title="Laundry Requests" icon={<Package className="h-3.5 w-3.5" />}>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-neutral-200 dark:border-neutral-800 bg-neutral-50/50 dark:bg-neutral-900/30 text-neutral-400">
                  <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Type</th>
                  <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Service</th>
                  <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Items</th>
                  <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Status</th>
                  <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Pickup</th>
                  <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Assigned</th>
                  <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Requested</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 dark:divide-neutral-900">
                {requests.map((r) => (
                  <tr key={r.id} className="hover:bg-neutral-50/50 dark:hover:bg-neutral-900/20 transition-colors">
                    <td className="px-4 py-3 font-semibold text-neutral-900 dark:text-white capitalize">{r.request_type?.replace('_', ' ')}</td>
                    <td className="px-4 py-3 capitalize">{r.service_type?.replace('_', ' ')}</td>
                    <td className="px-4 py-3 font-mono">{r.total_items || 0}</td>
                    <td className="px-4 py-3"><StatusBadge variant={STATUS_META[r.status]?.variant || 'neutral'}>{STATUS_META[r.status]?.label || r.status}</StatusBadge></td>
                    <td className="px-4 py-3 text-neutral-500">{r.pickup_location || '—'}</td>
                    <td className="px-4 py-3">{r.assigned_name ? <span className="flex items-center gap-1"><UserCheck className="h-3 w-3" />{r.assigned_name}</span> : '—'}</td>
                    <td className="px-4 py-3 text-neutral-400 font-mono">{formatDate(r.requested_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </SectionCard>
      )}

      <SimpleModal open={showForm} onClose={() => setShowForm(false)} title="New Laundry Request">
        <div className="space-y-3">
          <select value={formData.request_type} onChange={e => setFormData(f => ({ ...f, request_type: e.target.value }))} className="w-full bg-transparent border border-neutral-200 dark:border-neutral-800 rounded-lg text-sm px-3 py-2">
            <option value="guest_laundry">Guest Laundry</option>
            <option value="hotel_linen">Hotel Linen</option>
            <option value="uniform">Uniform</option>
          </select>
          <select value={formData.service_type} onChange={e => setFormData(f => ({ ...f, service_type: e.target.value }))} className="w-full bg-transparent border border-neutral-200 dark:border-neutral-800 rounded-lg text-sm px-3 py-2">
            <option value="wash">Wash</option>
            <option value="dry_clean">Dry Clean</option>
            <option value="iron">Iron</option>
            <option value="wash_fold">Wash & Fold</option>
            <option value="full_service">Full Service</option>
          </select>
          <input placeholder="Items (comma separated)" value={formData.items} onChange={e => setFormData(f => ({ ...f, items: e.target.value }))} className="w-full bg-transparent border border-neutral-200 dark:border-neutral-800 rounded-lg text-sm px-3 py-2" />
          <input placeholder="Pickup location" value={formData.pickup_location} onChange={e => setFormData(f => ({ ...f, pickup_location: e.target.value }))} className="w-full bg-transparent border border-neutral-200 dark:border-neutral-800 rounded-lg text-sm px-3 py-2" />
          <input placeholder="Delivery location" value={formData.delivery_location} onChange={e => setFormData(f => ({ ...f, delivery_location: e.target.value }))} className="w-full bg-transparent border border-neutral-200 dark:border-neutral-800 rounded-lg text-sm px-3 py-2" />
          <textarea placeholder="Special instructions" value={formData.special_instructions} onChange={e => setFormData(f => ({ ...f, special_instructions: e.target.value }))} className="w-full bg-transparent border border-neutral-200 dark:border-neutral-800 rounded-lg text-sm px-3 py-2" rows={2} />
          <div className="flex justify-end gap-2 pt-2">
            <button onClick={() => setShowForm(false)} className="rounded-lg border border-neutral-200 dark:border-neutral-800 px-4 py-2 text-xs font-semibold">Cancel</button>
            <button onClick={handleCreate} className="rounded-lg bg-neutral-900 text-white dark:bg-white dark:text-neutral-950 px-4 py-2 text-xs font-bold">Create</button>
          </div>
        </div>
      </SimpleModal>
    </div>
  );
}
