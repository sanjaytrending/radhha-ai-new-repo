'use client';

import React, { useState, useEffect } from 'react';
import {
  RefreshCw,
  Plus,
  X,
  Search,
  Percent,
  Tag,
  Calendar,
  ToggleLeft,
  ToggleRight,
  Loader2,
  Clock,
} from 'lucide-react';

interface Coupon {
  id: string;
  code: string;
  description: string | null;
  discount_type: string;
  discount_value: string;
  max_uses: number;
  used_count: number;
  max_uses_per_hotel: number;
  applicable_plans: string[];
  min_plan_amount: string;
  valid_from: string;
  valid_until: string;
  is_active: boolean;
  created_at: string;
}

export default function CouponsManagement() {
  const [coupons, setCoupons] = useState<Coupon[]>([]);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [lastRefreshed, setLastRefreshed] = useState<Date>(new Date());

  const [form, setForm] = useState({
    code: '',
    description: '',
    discountType: 'percentage',
    discountValue: '',
    maxUses: 0,
    maxUsesPerHotel: 1,
    applicablePlans: '[]',
    validFrom: '',
    validUntil: '',
  });

  const fetchCoupons = async () => {
    try {
      const params = new URLSearchParams();
      if (search) params.set('search', search);
      params.set('active', 'false');
      const res = await fetch(`/api/super-admin/coupons?${params.toString()}`);
      if (!res.ok) throw new Error('Failed to fetch coupons');
      const data = await res.json();
      setCoupons(data.coupons);
      setLastRefreshed(new Date());
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchCoupons();
  }, [search]);

  const handleToggle = async (couponId: string) => {
    setActionLoading(couponId);
    try {
      const res = await fetch('/api/super-admin/coupons', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'toggle-active', couponId }),
      });
      if (!res.ok) throw new Error('Toggle failed');
      fetchCoupons();
    } catch (err) {
      console.error(err);
    } finally {
      setActionLoading(null);
    }
  };

  const handleCreate = async () => {
    if (!form.code || !form.discountValue || !form.validFrom || !form.validUntil) return;
    setActionLoading('create');
    try {
      const res = await fetch('/api/super-admin/coupons', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'create-coupon', ...form, applicablePlans: JSON.parse(form.applicablePlans) }),
      });
      if (!res.ok) throw new Error('Create failed');
      setShowCreateModal(false);
      setForm({ code: '', description: '', discountType: 'percentage', discountValue: '', maxUses: 0, maxUsesPerHotel: 1, applicablePlans: '[]', validFrom: '', validUntil: '' });
      fetchCoupons();
    } catch (err) {
      console.error(err);
    } finally {
      setActionLoading(null);
    }
  };

  const isExpired = (coupon: Coupon) => new Date(coupon.valid_until) < new Date();

  return (
    <div className="space-y-8 max-w-7xl mx-auto">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">Coupon Definitions</h2>
          <p className="text-sm text-neutral-500 dark:text-neutral-400">
            Create and manage global discount coupons for platform billing.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <button
            onClick={() => setShowCreateModal(true)}
            className="flex items-center gap-2 bg-neutral-950 dark:bg-white text-white dark:text-neutral-950 rounded-xl px-4 py-2 text-sm font-semibold hover:opacity-90 transition-all shadow-xs"
          >
            <Plus className="h-4 w-4" />
            Create Coupon
          </button>
          <span className="flex items-center gap-1.5 text-xs text-neutral-400 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 px-3 py-1.5 rounded-lg shadow-2xs font-medium">
            <Clock className="h-3.5 w-3.5" />
            Updated {lastRefreshed.toLocaleTimeString()}
          </span>
          <button
            onClick={fetchCoupons}
            className="flex items-center gap-2 border border-neutral-200 dark:border-neutral-800 rounded-xl px-4 py-2 text-sm font-semibold hover:bg-neutral-50 transition-all"
          >
            <RefreshCw className="h-4 w-4" />
            Refresh
          </button>
        </div>
      </div>

      <div className="flex items-center gap-3">
        <div className="relative max-w-xs w-full">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-neutral-400" />
          <input
            type="text"
            placeholder="Search coupon code..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-9 pr-4 py-1.5 border border-neutral-200 dark:border-neutral-800 rounded-lg bg-neutral-50 dark:bg-neutral-950 text-xs focus:outline-hidden"
          />
        </div>
      </div>

      <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl overflow-hidden shadow-2xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-neutral-100 dark:border-neutral-800 bg-neutral-50/50 dark:bg-neutral-900/50 text-xs font-bold text-neutral-500 uppercase">
                <th className="px-6 py-4">Code</th>
                <th className="px-6 py-4">Type</th>
                <th className="px-6 py-4">Value</th>
                <th className="px-6 py-4">Uses</th>
                <th className="px-6 py-4">Valid Period</th>
                <th className="px-6 py-4">Status</th>
                <th className="px-6 py-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800/80 text-sm">
              {loading ? (
                <tr>
                  <td colSpan={7} className="text-center py-10 text-neutral-400">
                    <Loader2 className="h-5 w-5 animate-spin mx-auto mb-2" /> Loading coupons...
                  </td>
                </tr>
              ) : coupons.length === 0 ? (
                <tr>
                  <td colSpan={7} className="text-center py-10 text-neutral-400">No coupons defined yet.</td>
                </tr>
              ) : (
                coupons.map((c) => (
                  <tr key={c.id} className="hover:bg-neutral-50/40 dark:hover:bg-neutral-850/40 transition-colors">
                    <td className="px-6 py-4">
                      <span className="font-mono font-bold text-neutral-900 dark:text-white">{c.code}</span>
                      {c.description && <p className="text-[10px] text-neutral-400 mt-0.5">{c.description}</p>}
                    </td>
                    <td className="px-6 py-4 capitalize">
                      <span className="inline-flex items-center gap-1 text-xs font-semibold">
                        {c.discount_type === 'percentage' ? <Percent className="h-3 w-3" /> : <Tag className="h-3 w-3" />}
                        {c.discount_type}
                      </span>
                    </td>
                    <td className="px-6 py-4 font-bold text-neutral-900 dark:text-white">
                      {c.discount_type === 'percentage' ? `${c.discount_value}%` : `₹${parseFloat(c.discount_value).toLocaleString()}`}
                    </td>
                    <td className="px-6 py-4 text-xs">
                      <span className="font-semibold">{c.used_count}</span>
                      <span className="text-neutral-400">/{c.max_uses || '∞'}</span>
                      <p className="text-[10px] text-neutral-400">Per hotel: {c.max_uses_per_hotel}</p>
                    </td>
                    <td className="px-6 py-4 text-xs">
                      <div className="flex items-center gap-1 text-neutral-400">
                        <Calendar className="h-3 w-3" />
                        <span>{new Date(c.valid_from).toLocaleDateString()}</span>
                      </div>
                      <div className="flex items-center gap-1 text-neutral-400 mt-0.5">
                        <Calendar className="h-3 w-3" />
                        <span>{new Date(c.valid_until).toLocaleDateString()}</span>
                      </div>
                    </td>
                    <td className="px-6 py-4">
                      <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        isExpired(c)
                          ? 'bg-neutral-100 text-neutral-500 dark:bg-neutral-800'
                          : c.is_active
                          ? 'bg-green-100 text-green-700 dark:bg-green-950/40 dark:text-green-400'
                          : 'bg-rose-100 text-rose-700 dark:bg-rose-950/40 dark:text-rose-400'
                      }`}>
                        {isExpired(c) ? 'Expired' : c.is_active ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td className="px-6 py-4 text-right">
                      <button
                        onClick={() => handleToggle(c.id)}
                        disabled={actionLoading === c.id || isExpired(c)}
                        className={`p-1.5 rounded-lg disabled:opacity-40 ${
                          c.is_active
                            ? 'text-amber-600 hover:bg-amber-50 dark:hover:bg-amber-950/40'
                            : 'text-green-600 hover:bg-green-50 dark:hover:bg-green-950/40'
                        }`}
                        title={c.is_active ? 'Deactivate' : 'Activate'}
                      >
                        {c.is_active ? <ToggleRight className="h-4 w-4" /> : <ToggleLeft className="h-4 w-4" />}
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-neutral-950/60 backdrop-blur-xs p-4">
          <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl max-w-lg w-full p-6 shadow-2xl space-y-6">
            <div className="flex items-center justify-between border-b border-neutral-100 dark:border-neutral-800 pb-4">
              <h3 className="text-lg font-bold">Create Coupon</h3>
              <button onClick={() => setShowCreateModal(false)} className="text-neutral-400"><X className="h-5 w-5" /></button>
            </div>
            <div className="space-y-4 max-h-[60vh] overflow-y-auto pr-1">
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-neutral-400 block">Code *</label>
                  <input
                    type="text"
                    value={form.code}
                    onChange={(e) => setForm(f => ({ ...f, code: e.target.value.toUpperCase() }))}
                    placeholder="WELCOME50"
                    className="w-full px-3 py-2 border border-neutral-200 dark:border-neutral-800 rounded-xl bg-neutral-50 dark:bg-neutral-950 text-sm font-mono"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-neutral-400 block">Type</label>
                  <select
                    value={form.discountType}
                    onChange={(e) => setForm(f => ({ ...f, discountType: e.target.value }))}
                    className="w-full border border-neutral-200 dark:border-neutral-800 rounded-xl p-2.5 text-sm bg-neutral-50 dark:bg-neutral-950"
                  >
                    <option value="percentage">Percentage</option>
                    <option value="fixed">Fixed (₹)</option>
                  </select>
                </div>
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-neutral-400 block">Description</label>
                <input
                  type="text"
                  value={form.description}
                  onChange={(e) => setForm(f => ({ ...f, description: e.target.value }))}
                  placeholder="50% off on first month"
                  className="w-full px-3 py-2 border border-neutral-200 dark:border-neutral-800 rounded-xl bg-neutral-50 dark:bg-neutral-950 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-neutral-400 block">Value *</label>
                  <input
                    type="number"
                    value={form.discountValue}
                    onChange={(e) => setForm(f => ({ ...f, discountValue: e.target.value }))}
                    placeholder={form.discountType === 'percentage' ? '50' : '1000'}
                    className="w-full px-3 py-2 border border-neutral-200 dark:border-neutral-800 rounded-xl bg-neutral-50 dark:bg-neutral-950 text-sm"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-neutral-400 block">Max Uses (0 = unlimited)</label>
                  <input
                    type="number"
                    value={form.maxUses}
                    onChange={(e) => setForm(f => ({ ...f, maxUses: parseInt(e.target.value) || 0 }))}
                    className="w-full px-3 py-2 border border-neutral-200 dark:border-neutral-800 rounded-xl bg-neutral-50 dark:bg-neutral-950 text-sm"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-neutral-400 block">Per-Hotel Limit</label>
                  <input
                    type="number"
                    value={form.maxUsesPerHotel}
                    onChange={(e) => setForm(f => ({ ...f, maxUsesPerHotel: parseInt(e.target.value) || 1 }))}
                    className="w-full px-3 py-2 border border-neutral-200 dark:border-neutral-800 rounded-xl bg-neutral-50 dark:bg-neutral-950 text-sm"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-neutral-400 block">Applicable Plans (JSON)</label>
                  <input
                    type="text"
                    value={form.applicablePlans}
                    onChange={(e) => setForm(f => ({ ...f, applicablePlans: e.target.value }))}
                    placeholder='["starter","professional"]'
                    className="w-full px-3 py-2 border border-neutral-200 dark:border-neutral-800 rounded-xl bg-neutral-50 dark:bg-neutral-950 text-sm font-mono"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-neutral-400 block">Valid From *</label>
                  <input
                    type="date"
                    value={form.validFrom}
                    onChange={(e) => setForm(f => ({ ...f, validFrom: e.target.value }))}
                    className="w-full px-3 py-2 border border-neutral-200 dark:border-neutral-800 rounded-xl bg-neutral-50 dark:bg-neutral-950 text-sm"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-neutral-400 block">Valid Until *</label>
                  <input
                    type="date"
                    value={form.validUntil}
                    onChange={(e) => setForm(f => ({ ...f, validUntil: e.target.value }))}
                    className="w-full px-3 py-2 border border-neutral-200 dark:border-neutral-800 rounded-xl bg-neutral-50 dark:bg-neutral-950 text-sm"
                  />
                </div>
              </div>
            </div>
            <div className="flex justify-end gap-3 border-t border-neutral-100 dark:border-neutral-800 pt-4">
              <button onClick={() => setShowCreateModal(false)} className="border border-neutral-200 dark:border-neutral-800 rounded-xl px-4 py-2 text-sm font-semibold">Cancel</button>
              <button
                onClick={handleCreate}
                disabled={!form.code || !form.discountValue || !form.validFrom || !form.validUntil || actionLoading === 'create'}
                className="bg-neutral-950 dark:bg-white text-white dark:text-neutral-950 rounded-xl px-4.5 py-2 text-sm font-semibold hover:opacity-90 disabled:opacity-50"
              >
                Create Coupon
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
