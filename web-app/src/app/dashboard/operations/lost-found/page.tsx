'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { useSession } from 'next-auth/react';
import { Search, Package, Archive, RotateCcw, Clock, UserCheck, Plus } from 'lucide-react';
import StatusBadge from '@/components/ui/StatusBadge';
import { PageHeader, StatsCards, LoadingSkeleton, EmptyState, SectionCard, SimpleModal, formatDate } from '@/components/operations/shared';

const STATUS_META: Record<string, { label: string; variant: 'success' | 'warning' | 'error' | 'info' | 'neutral' | 'brand' }> = {
  found: { label: 'Found', variant: 'warning' },
  stored: { label: 'Stored', variant: 'info' },
  contacted: { label: 'Contacted', variant: 'brand' },
  returned: { label: 'Returned', variant: 'success' },
  archived: { label: 'Archived', variant: 'neutral' },
  disposed: { label: 'Disposed', variant: 'error' },
};

const CATEGORIES = ['electronics','clothing','jewelry','documents','bags','keys','accessories','toiletries','other'];

export default function LostFoundPage() {
  const { data: session } = useSession();
  const hotelId = (session?.user as any)?.hotel_id;
  const [items, setItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [formData, setFormData] = useState({ item_name: '', category: 'electronics', description: '', found_location: '', storage_location: '', notes: '' });

  const fetchLostFound = useCallback(async () => {
    if (!hotelId) return;
    setLoading(true);
    try {
      const params = new URLSearchParams({ hotel_id: hotelId });
      if (filter) params.set('status', filter);
      const res = await window.fetch(`/api/operations/lost-found?${params}`);
      const d = await res.json();
      if (d.success) setItems(d.data || []);
    } catch (err) { console.error(err); }
    finally { setLoading(false); }
  }, [hotelId, filter]);

  useEffect(() => { fetchLostFound(); }, [fetchLostFound]);

  const handleCreate = async () => {
    try {
      await window.fetch('/api/operations/lost-found', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ hotel_id: hotelId, ...formData }) });
      setShowForm(false);
      setFormData({ item_name: '', category: 'electronics', description: '', found_location: '', storage_location: '', notes: '' });
      fetchLostFound();
    } catch (err) { console.error(err); }
  };

  const returned = items.filter(i => i.status === 'returned');
  const stored = items.filter(i => i.status === 'stored');
  const pending = items.filter(i => i.status === 'found' || i.status === 'contacted');

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <PageHeader title="Lost & Found" description="Track found items and manage returns to guests." onRefresh={fetchLostFound} onAdd={() => setShowForm(true)} addLabel="Add Item" />

      <StatsCards cards={[
        { label: 'Unclaimed', value: pending.length, icon: <Clock className="h-4 w-4" />, color: 'text-amber-600 dark:text-amber-400' },
        { label: 'In Storage', value: stored.length, icon: <Archive className="h-4 w-4" />, color: 'text-blue-600 dark:text-blue-400' },
        { label: 'Returned', value: returned.length, icon: <RotateCcw className="h-4 w-4" />, color: 'text-emerald-600 dark:text-emerald-400' },
        { label: 'Total', value: items.length, icon: <Package className="h-4 w-4" />, color: 'text-indigo-600 dark:text-indigo-400' },
      ]} />

      <div className="flex gap-2 flex-wrap">
        {['','found','stored','contacted','returned','archived'].map(s => (
          <button key={s} onClick={() => setFilter(s)} className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${filter === s ? 'bg-neutral-900 text-white dark:bg-white dark:text-neutral-950' : 'border border-neutral-200 dark:border-neutral-800 hover:bg-neutral-50 dark:hover:bg-neutral-900'}`}>
            {s ? STATUS_META[s]?.label || s : 'All'}
          </button>
        ))}
      </div>

      {loading ? <LoadingSkeleton /> : items.length === 0 ? (
        <EmptyState icon={<Search className="h-8 w-8" />} title="No lost & found items" />
      ) : (
        <SectionCard title="Found Items" icon={<Package className="h-3.5 w-3.5" />}>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-neutral-200 dark:border-neutral-800 bg-neutral-50/50 dark:bg-neutral-900/30 text-neutral-400">
                  <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Item</th>
                  <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Category</th>
                  <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Location</th>
                  <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Status</th>
                  <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Found By</th>
                  <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 dark:divide-neutral-900">
                {items.map((item) => (
                  <tr key={item.id} className="hover:bg-neutral-50/50 dark:hover:bg-neutral-900/20 transition-colors">
                    <td className="px-4 py-3"><div className="font-semibold text-neutral-900 dark:text-white text-xs">{item.item_name}</div></td>
                    <td className="px-4 py-3 capitalize text-neutral-500">{item.category}</td>
                    <td className="px-4 py-3 text-neutral-500">{item.found_location || '—'}</td>
                    <td className="px-4 py-3"><StatusBadge variant={STATUS_META[item.status]?.variant || 'neutral'}>{STATUS_META[item.status]?.label || item.status}</StatusBadge></td>
                    <td className="px-4 py-3">{item.found_by_name || '—'}</td>
                    <td className="px-4 py-3 text-neutral-400 font-mono">{formatDate(item.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </SectionCard>
      )}

      <SimpleModal open={showForm} onClose={() => setShowForm(false)} title="Report Found Item">
        <div className="space-y-3">
          <input placeholder="Item name *" value={formData.item_name} onChange={e => setFormData(f => ({ ...f, item_name: e.target.value }))} className="w-full bg-transparent border border-neutral-200 dark:border-neutral-800 rounded-lg text-sm px-3 py-2" />
          <select value={formData.category} onChange={e => setFormData(f => ({ ...f, category: e.target.value }))} className="w-full bg-transparent border border-neutral-200 dark:border-neutral-800 rounded-lg text-sm px-3 py-2">
            {CATEGORIES.map(c => <option key={c} value={c} className="capitalize">{c}</option>)}
          </select>
          <textarea placeholder="Description" value={formData.description} onChange={e => setFormData(f => ({ ...f, description: e.target.value }))} className="w-full bg-transparent border border-neutral-200 dark:border-neutral-800 rounded-lg text-sm px-3 py-2" rows={2} />
          <input placeholder="Found location" value={formData.found_location} onChange={e => setFormData(f => ({ ...f, found_location: e.target.value }))} className="w-full bg-transparent border border-neutral-200 dark:border-neutral-800 rounded-lg text-sm px-3 py-2" />
          <input placeholder="Storage location" value={formData.storage_location} onChange={e => setFormData(f => ({ ...f, storage_location: e.target.value }))} className="w-full bg-transparent border border-neutral-200 dark:border-neutral-800 rounded-lg text-sm px-3 py-2" />
          <div className="flex justify-end gap-2 pt-2">
            <button onClick={() => setShowForm(false)} className="rounded-lg border border-neutral-200 dark:border-neutral-800 px-4 py-2 text-xs font-semibold">Cancel</button>
            <button onClick={handleCreate} className="rounded-lg bg-neutral-900 text-white dark:bg-white dark:text-neutral-950 px-4 py-2 text-xs font-bold">Save</button>
          </div>
        </div>
      </SimpleModal>
    </div>
  );
}
