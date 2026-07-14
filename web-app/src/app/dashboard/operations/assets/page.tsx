'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { useSession } from 'next-auth/react';
import { Package, Clock, CheckCircle2, AlertTriangle, Wrench, Plus, Tag, Search } from 'lucide-react';
import StatusBadge from '@/components/ui/StatusBadge';
import { PageHeader, StatsCards, LoadingSkeleton, EmptyState, SectionCard, SimpleModal, formatDate } from '@/components/operations/shared';

export default function AssetsPage() {
  const { data: session } = useSession();
  const hotelId = (session?.user as any)?.hotel_id;
  const [assets, setAssets] = useState<any[]>([]);
  const [categories, setCategories] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'assets' | 'maintenance'>('assets');
  const [catFilter, setCatFilter] = useState('');

  const fetchAssets = useCallback(async () => {
    if (!hotelId) return;
    setLoading(true);
    try {
      const [aRes, cRes] = await Promise.all([
        window.fetch(`/api/operations/assets?hotel_id=${hotelId}${catFilter ? `&category_id=${catFilter}` : ''}`),
        window.fetch(`/api/operations/assets/categories?hotel_id=${hotelId}`),
      ]);
      const a = await aRes.json(); const c = await cRes.json();
      if (a.success) setAssets(a.data || []);
      if (c.success) setCategories(c.data || []);
    } catch (err) { console.error(err); }
    finally { setLoading(false); }
  }, [hotelId, catFilter]);

  useEffect(() => { fetchAssets(); }, [fetchAssets]);

  const active = assets.filter(a => a.status === 'active');
  const maintenance = assets.filter(a => a.status === 'maintenance');
  const retired = assets.filter(a => a.status === 'retired');

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <PageHeader title="Asset Tracking" description="Track hotel assets, maintenance schedules, and depreciation." onRefresh={fetchAssets} />

      <StatsCards cards={[
        { label: 'Active', value: active.length, icon: <CheckCircle2 className="h-4 w-4" />, color: 'text-emerald-600 dark:text-emerald-400' },
        { label: 'In Maintenance', value: maintenance.length, icon: <Wrench className="h-4 w-4" />, color: 'text-amber-600 dark:text-amber-400' },
        { label: 'Retired', value: retired.length, icon: <Package className="h-4 w-4" />, color: 'text-neutral-600 dark:text-neutral-400' },
        { label: 'Total', value: assets.length, icon: <Tag className="h-4 w-4" />, color: 'text-indigo-600 dark:text-indigo-400' },
      ]} />

      <div className="border-b border-neutral-200 dark:border-neutral-800">
        <nav className="flex space-x-6">
          {[
            { id: 'assets' as const, label: 'All Assets', icon: <Package className="h-4 w-4" /> },
            { id: 'maintenance' as const, label: 'Maintenance Logs', icon: <Wrench className="h-4 w-4" /> },
          ].map(tab => (
            <button key={tab.id} onClick={() => setActiveTab(tab.id)}
              className={`pb-3 px-1 text-xs font-bold tracking-wider transition-all duration-200 border-b-2 flex items-center gap-2 ${activeTab === tab.id ? 'border-neutral-900 dark:border-white text-neutral-900 dark:text-white' : 'border-transparent text-neutral-400'}`}>
              {tab.icon} {tab.label}
            </button>
          ))}
        </nav>
      </div>

      {activeTab === 'assets' && (
        <>
          <div className="flex gap-2 flex-wrap">
            <button onClick={() => setCatFilter('')} className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${!catFilter ? 'bg-neutral-900 text-white dark:bg-white dark:text-neutral-950' : 'border border-neutral-200 dark:border-neutral-800'}`}>All</button>
            {categories.map(c => (
              <button key={c.id} onClick={() => setCatFilter(c.id)} className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${catFilter === c.id ? 'bg-neutral-900 text-white dark:bg-white dark:text-neutral-950' : 'border border-neutral-200 dark:border-neutral-800 hover:bg-neutral-50'}`}>{c.name}</button>
            ))}
          </div>

          {loading ? <LoadingSkeleton /> : assets.length === 0 ? (
            <EmptyState icon={<Package className="h-8 w-8" />} title="No assets found" />
          ) : (
            <SectionCard title="Hotel Assets" icon={<Tag className="h-3.5 w-3.5" />}>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-neutral-200 dark:border-neutral-800 bg-neutral-50/50 dark:bg-neutral-900/30 text-neutral-400">
                      <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Asset</th>
                      <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Tag</th>
                      <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Category</th>
                      <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Location</th>
                      <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Status</th>
                      <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Value</th>
                      <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Warranty</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100 dark:divide-neutral-900">
                    {assets.map(a => (
                      <tr key={a.id} className="hover:bg-neutral-50/50 dark:hover:bg-neutral-900/20 transition-colors">
                        <td className="px-4 py-3"><div className="font-semibold text-neutral-900 dark:text-white text-xs">{a.asset_name}</div><div className="text-[10px] text-neutral-400">{a.brand} {a.model}</div></td>
                        <td className="px-4 py-3 font-mono text-[10px] text-neutral-500">{a.asset_tag || '—'}</td>
                        <td className="px-4 py-3 text-neutral-500">{a.category_name || '—'}</td>
                        <td className="px-4 py-3 text-neutral-500">{a.location || '—'}</td>
                        <td className="px-4 py-3"><StatusBadge variant={a.status === 'active' ? 'success' : a.status === 'maintenance' ? 'warning' : a.status === 'retired' ? 'neutral' : 'error'}>{a.status}</StatusBadge></td>
                        <td className="px-4 py-3 font-semibold">₹{Number(a.current_value || a.purchase_price || 0).toFixed(2)}</td>
                        <td className="px-4 py-3 text-neutral-400 text-[10px]">{a.warranty_expiry ? formatDate(a.warranty_expiry) : '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </SectionCard>
          )}
        </>
      )}

      {activeTab === 'maintenance' && <MaintenanceTab hotelId={hotelId} />}
    </div>
  );
}

function MaintenanceTab({ hotelId }: { hotelId: string }) {
  const [logs, setLogs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!hotelId) return;
    fetch(`/api/operations/asset-maintenance?hotel_id=${hotelId}`)
      .then(r => r.json())
      .then(d => { if (d.success) setLogs(d.data || []); })
      .finally(() => setLoading(false));
  }, [hotelId]);

  return (
    <SectionCard title="Asset Maintenance Logs" icon={<Wrench className="h-3.5 w-3.5" />}>
      {loading ? <LoadingSkeleton /> : logs.length === 0 ? (
        <EmptyState icon={<Wrench className="h-8 w-8" />} title="No maintenance logs" />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead><tr className="border-b border-neutral-200 dark:border-neutral-800 bg-neutral-50/50 dark:bg-neutral-900/30 text-neutral-400">
              <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Asset</th>
              <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Type</th>
              <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Description</th>
              <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Cost</th>
              <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Performed By</th>
              <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Date</th>
            </tr></thead>
            <tbody className="divide-y divide-neutral-100 dark:divide-neutral-900">
              {logs.map(l => (
                <tr key={l.id}>
                  <td className="px-4 py-3 font-semibold text-neutral-900 dark:text-white">{l.asset_name}</td>
                  <td className="px-4 py-3 capitalize">{l.maintenance_type}</td>
                  <td className="px-4 py-3 text-neutral-500">{l.description}</td>
                  <td className="px-4 py-3 font-semibold">₹{Number(l.cost).toFixed(2)}</td>
                  <td className="px-4 py-3">{l.performed_by || '—'}</td>
                  <td className="px-4 py-3 text-neutral-400 text-[10px]">{formatDate(l.created_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </SectionCard>
  );
}