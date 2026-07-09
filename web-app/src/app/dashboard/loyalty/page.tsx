'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { useSession } from 'next-auth/react';
import {
  Award, Gift, TrendingUp, Users, RefreshCw, Loader2,
  Plus, Star, ChevronRight, Wallet, Clock, Crown,
  Medal, X, BarChart3, Gem, Zap, AlertTriangle
} from 'lucide-react';

interface Tier {
  id: string;
  name: string;
  tier_level: number;
  min_points: number;
  min_stays: number;
  min_spend: number;
  benefits: Record<string, any>;
  multiplier: number;
  is_active: boolean;
  member_count: number;
}

interface LoyaltyGuest {
  id: string;
  guest_name: string;
  guest_email: string;
  points_balance: number;
  lifetime_points: number;
  tier_name: string | null;
  current_tier_id: string | null;
}

interface LoyaltyStats {
  enrolled_guests: number;
  total_points_awarded: number;
  points_redeemed: number;
  active_tiers: number;
}

interface ExpiringGuest {
  id: string;
  guest_name: string;
  guest_email: string;
  points_balance: number;
  updated_at: string;
}

const initialTierForm = {
  name: '', tier_level: 1, min_points: 0, min_stays: 0, min_spend: 0,
  benefits: '{}', multiplier: 1.0,
};

export default function LoyaltyPage() {
  const { data: session } = useSession();
  const hotelId = (session?.user as any)?.hotel_id;

  const [tiers, setTiers] = useState<Tier[]>([]);
  const [guests, setGuests] = useState<LoyaltyGuest[]>([]);
  const [stats, setStats] = useState<LoyaltyStats | null>(null);
  const [expiring, setExpiring] = useState<ExpiringGuest[]>([]);
  const [loading, setLoading] = useState(true);
  const [guestSearch, setGuestSearch] = useState('');
  const [guestPage, setGuestPage] = useState(1);
  const [guestTotal, setGuestTotal] = useState(0);
  const [showTierModal, setShowTierModal] = useState(false);
  const [showAwardModal, setShowAwardModal] = useState(false);
  const [showRedeemModal, setShowRedeemModal] = useState(false);
  const [selectedGuest, setSelectedGuest] = useState<LoyaltyGuest | null>(null);
  const [awardPoints, setAwardPoints] = useState(100);
  const [redeemAmount, setRedeemAmount] = useState(100);
  const [redeemDesc, setRedeemDesc] = useState('');
  const [tierForm, setTierForm] = useState(initialTierForm);
  const [saving, setSaving] = useState(false);
  const [tab, setTab] = useState<'overview' | 'tiers' | 'guests'>('overview');

  const PAGE_SIZE = 20;

  const fetchData = useCallback(async () => {
    if (!hotelId) return;
    setLoading(true);
    try {
      const [statsRes, tiersRes, guestsRes, expiringRes] = await Promise.all([
        fetch(`/api/loyalty?hotel_id=${hotelId}&action=stats`),
        fetch(`/api/loyalty/tiers?hotel_id=${hotelId}`),
        fetch(`/api/loyalty?hotel_id=${hotelId}&action=guests&search=${guestSearch}&offset=${(guestPage - 1) * PAGE_SIZE}&limit=${PAGE_SIZE}`),
        fetch(`/api/loyalty?hotel_id=${hotelId}&action=expiring`),
      ]);
      const statsData = await statsRes.json();
      const tiersData = await tiersRes.json();
      const guestsData = await guestsRes.json();
      const expiringData = await expiringRes.json();
      if (statsData.success) setStats(statsData.stats);
      if (tiersData.success) setTiers(tiersData.tiers);
      if (guestsData.success) { setGuests(guestsData.guests); setGuestTotal(guestsData.total); }
      if (expiringData.success) setExpiring(expiringData.expiring);
    } catch (err) {
      console.error('[Loyalty] Fetch failed:', err);
    } finally {
      setLoading(false);
    }
  }, [hotelId, guestSearch, guestPage]);

  useEffect(() => { fetchData(); }, [fetchData]);

  const createTier = async () => {
    setSaving(true);
    try {
      let benefits: Record<string, any> = {};
      try { benefits = JSON.parse(tierForm.benefits); } catch { benefits = {}; }
      const res = await fetch('/api/loyalty/tiers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...tierForm, benefits, hotel_id: hotelId, action: 'create' }),
      });
      const data = await res.json();
      if (data.success) {
        setShowTierModal(false);
        setTierForm(initialTierForm);
        fetchData();
      }
    } catch (err) {
      console.error('[Loyalty] Create tier failed:', err);
    } finally {
      setSaving(false);
    }
  };

  const awardPointsAction = async () => {
    if (!selectedGuest) return;
    setSaving(true);
    try {
      const res = await fetch('/api/loyalty', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'award', guest_id: selectedGuest.id,
          points: awardPoints, type: 'earn', hotel_id: hotelId,
        }),
      });
      const data = await res.json();
      if (data.success) {
        setShowAwardModal(false);
        setSelectedGuest(null);
        setAwardPoints(100);
        fetchData();
      }
    } catch (err) {
      console.error('[Loyalty] Award failed:', err);
    } finally {
      setSaving(false);
    }
  };

  const redeemPointsAction = async () => {
    if (!selectedGuest) return;
    setSaving(true);
    try {
      const res = await fetch('/api/loyalty', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'redeem', guest_id: selectedGuest.id,
          points: redeemAmount, description: redeemDesc, hotel_id: hotelId,
        }),
      });
      const data = await res.json();
      if (data.success) {
        setShowRedeemModal(false);
        setSelectedGuest(null);
        setRedeemAmount(100);
        setRedeemDesc('');
        fetchData();
      }
    } catch (err) {
      console.error('[Loyalty] Redeem failed:', err);
    } finally {
      setSaving(false);
    }
  };

  const processExpiring = async () => {
    try {
      const res = await fetch('/api/loyalty', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'process_expiring', hotel_id: hotelId }),
      });
      const data = await res.json();
      if (data.success) fetchData();
    } catch (err) {
      console.error('[Loyalty] Process expiring failed:', err);
    }
  };

  const totalPages = Math.ceil(guestTotal / PAGE_SIZE);

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between border-b border-neutral-200 dark:border-neutral-800 pb-5">
        <div>
          <h1 className="text-xl font-bold tracking-tight">Loyalty Engine</h1>
          <p className="text-xs text-neutral-500 mt-0.5">Manage loyalty tiers, points, and guest rewards.</p>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={processExpiring} className="rounded-lg border border-neutral-200 dark:border-neutral-800 p-2 hover:bg-neutral-50 dark:hover:bg-neutral-900 transition-colors" title="Process expiring points">
            <Clock className="h-4 w-4" />
          </button>
          <button onClick={fetchData} className="rounded-lg border border-neutral-200 dark:border-neutral-800 p-2 hover:bg-neutral-50 dark:hover:bg-neutral-900 transition-colors">
            <RefreshCw className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* KPIs */}
      <div className="grid gap-3 sm:grid-cols-4">
        {[
          { label: 'Enrolled Guests', value: stats?.enrolled_guests ?? 0, icon: <Users className="h-4 w-4" />, color: 'text-indigo-600 dark:text-indigo-400' },
          { label: 'Points Awarded', value: (stats?.total_points_awarded ?? 0).toLocaleString(), icon: <Award className="h-4 w-4" />, color: 'text-emerald-600 dark:text-emerald-400' },
          { label: 'Points Redeemed', value: (stats?.points_redeemed ?? 0).toLocaleString(), icon: <Gift className="h-4 w-4" />, color: 'text-amber-600 dark:text-amber-400' },
          { label: 'Active Tiers', value: stats?.active_tiers ?? 0, icon: <Crown className="h-4 w-4" />, color: 'text-rose-600 dark:text-rose-400' },
        ].map((card, i) => (
          <div key={i} className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-4 shadow-xs">
            <div className="flex items-center justify-between text-neutral-400 mb-2">
              <span className="text-[10px] font-semibold uppercase tracking-wider">{card.label}</span>
              <span className={card.color}>{card.icon}</span>
            </div>
            <div className={`text-2xl font-bold ${card.color}`}>{card.value}</div>
          </div>
        ))}
      </div>

      {/* Expiring Alert */}
      {expiring.length > 0 && (
        <div className="rounded-xl border border-amber-200 dark:border-amber-900/50 bg-amber-50 dark:bg-amber-950/20 p-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <AlertTriangle className="h-5 w-5 text-amber-600 dark:text-amber-400" />
            <div>
              <p className="text-sm font-semibold text-amber-800 dark:text-amber-300">
                {expiring.length} guest(s) have points expiring within 30 days
              </p>
              <p className="text-xs text-amber-600 dark:text-amber-400">
                Total points at risk: {expiring.reduce((sum, g) => sum + g.points_balance, 0).toLocaleString()}
              </p>
            </div>
          </div>
          <button onClick={processExpiring} className="rounded-lg bg-amber-600 hover:bg-amber-700 text-white px-3 py-1.5 text-xs font-semibold transition-colors">
            Process Now
          </button>
        </div>
      )}

      {/* Tabs */}
      <div className="flex gap-1 border-b border-neutral-200 dark:border-neutral-800">
        {(['overview', 'tiers', 'guests'] as const).map((t) => (
          <button key={t} onClick={() => setTab(t)}
            className={`px-4 py-2.5 text-xs font-semibold uppercase tracking-wider transition-colors border-b-2 -mb-[1px] ${
              tab === t
                ? 'border-indigo-600 text-indigo-600 dark:border-indigo-400 dark:text-indigo-400'
                : 'border-transparent text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-300'
            }`}>
            {t === 'overview' && <><BarChart3 className="h-3.5 w-3.5 inline mr-1.5" />Overview</>}
            {t === 'tiers' && <><Crown className="h-3.5 w-3.5 inline mr-1.5" />Tiers</>}
            {t === 'guests' && <><Users className="h-3.5 w-3.5 inline mr-1.5" />Guests</>}
          </button>
        ))}
      </div>

      {/* Overview Tab */}
      {tab === 'overview' && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {tiers.map((tier) => (
            <div key={tier.id} className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-5 shadow-xs">
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2">
                  <Gem className="h-4 w-4 text-indigo-500" />
                  <h3 className="font-bold text-neutral-900 dark:text-white">{tier.name}</h3>
                </div>
                <span className="text-[10px] font-mono text-neutral-400">Level {tier.tier_level}</span>
              </div>
              <div className="space-y-1.5 text-xs text-neutral-500">
                <div className="flex justify-between"><span>Min Points</span><span className="font-semibold text-neutral-700 dark:text-neutral-300">{tier.min_points.toLocaleString()}</span></div>
                <div className="flex justify-between"><span>Min Stays</span><span className="font-semibold">{tier.min_stays}</span></div>
                <div className="flex justify-between"><span>Min Spend</span><span className="font-semibold">₹{tier.min_spend.toLocaleString()}</span></div>
                <div className="flex justify-between"><span>Multiplier</span><span className="font-semibold text-emerald-600">{tier.multiplier}x</span></div>
                <div className="flex justify-between"><span>Members</span><span className="font-semibold text-indigo-600">{tier.member_count}</span></div>
              </div>
            </div>
          ))}
          <button onClick={() => setShowTierModal(true)}
            className="rounded-xl border-2 border-dashed border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-5 shadow-xs flex items-center justify-center gap-2 hover:border-indigo-400 transition-colors text-neutral-400 hover:text-indigo-600">
            <Plus className="h-5 w-5" />
            <span className="text-sm font-semibold">Add Tier</span>
          </button>
        </div>
      )}

      {/* Tiers Tab */}
      {tab === 'tiers' && (
        <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 overflow-hidden">
          <div className="p-4 border-b border-neutral-200 dark:border-neutral-800 flex items-center justify-between">
            <h3 className="text-sm font-bold">Tier Configuration</h3>
            <button onClick={() => setShowTierModal(true)}
              className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white px-3 py-1.5 text-xs font-semibold transition-colors">
              <Plus className="h-3.5 w-3.5" /> Create Tier
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-neutral-200 dark:border-neutral-800 bg-neutral-50/50 dark:bg-neutral-900/30 text-neutral-400">
                  <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Level</th>
                  <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Name</th>
                  <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Min Points</th>
                  <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Min Stays</th>
                  <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Min Spend</th>
                  <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Multiplier</th>
                  <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Members</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 dark:divide-neutral-900">
                {tiers.map((tier) => (
                  <tr key={tier.id} className="hover:bg-neutral-50/50 dark:hover:bg-neutral-900/20">
                    <td className="px-4 py-3"><span className="font-mono">{tier.tier_level}</span></td>
                    <td className="px-4 py-3 font-semibold text-neutral-900 dark:text-white">{tier.name}</td>
                    <td className="px-4 py-3 font-mono">{tier.min_points.toLocaleString()}</td>
                    <td className="px-4 py-3">{tier.min_stays}</td>
                    <td className="px-4 py-3">₹{tier.min_spend.toLocaleString()}</td>
                    <td className="px-4 py-3"><span className="text-emerald-600 font-semibold">{tier.multiplier}x</span></td>
                    <td className="px-4 py-3">{tier.member_count}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Guests Tab */}
      {tab === 'guests' && (
        <div className="space-y-4">
          <div className="flex gap-3">
            <div className="relative flex-1">
              <input
                type="text"
                placeholder="Search guests..."
                value={guestSearch}
                onChange={e => { setGuestSearch(e.target.value); setGuestPage(1); }}
                className="w-full bg-transparent border border-neutral-200 dark:border-neutral-800 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-neutral-400"
              />
            </div>
          </div>

          <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 overflow-hidden">
            {loading ? (
              <div className="flex h-32 items-center justify-center">
                <Loader2 className="h-5 w-5 animate-spin text-neutral-400" />
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-neutral-200 dark:border-neutral-800 bg-neutral-50/50 dark:bg-neutral-900/30 text-neutral-400">
                      <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Guest</th>
                      <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Tier</th>
                      <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Balance</th>
                      <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Lifetime</th>
                      <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100 dark:divide-neutral-900">
                    {guests.map((guest) => (
                      <tr key={guest.id} className="hover:bg-neutral-50/50 dark:hover:bg-neutral-900/20">
                        <td className="px-4 py-3">
                          <div>
                            <div className="font-semibold text-neutral-900 dark:text-white">{guest.guest_name}</div>
                            <div className="text-[10px] text-neutral-400">{guest.guest_email}</div>
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          {guest.tier_name ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 dark:bg-indigo-950/30 px-2 py-0.5 text-[10px] font-semibold text-indigo-700 dark:text-indigo-400">
                              <Crown className="h-3 w-3" /> {guest.tier_name}
                            </span>
                          ) : (
                            <span className="text-neutral-400">—</span>
                          )}
                        </td>
                        <td className="px-4 py-3 font-mono font-bold text-neutral-900 dark:text-white">{guest.points_balance.toLocaleString()}</td>
                        <td className="px-4 py-3 font-mono text-neutral-500">{guest.lifetime_points.toLocaleString()}</td>
                        <td className="px-4 py-3">
                          <div className="flex gap-1">
                            <button onClick={() => { setSelectedGuest(guest); setShowAwardModal(true); }}
                              className="rounded-lg border border-neutral-200 dark:border-neutral-800 hover:bg-neutral-50 dark:hover:bg-neutral-900 px-2 py-1 text-[10px] font-semibold transition-colors">
                              <Award className="h-3 w-3 inline mr-1" />Award
                            </button>
                            <button onClick={() => { setSelectedGuest(guest); setShowRedeemModal(true); }}
                              className="rounded-lg border border-neutral-200 dark:border-neutral-800 hover:bg-neutral-50 dark:hover:bg-neutral-900 px-2 py-1 text-[10px] font-semibold transition-colors">
                              <Gift className="h-3 w-3 inline mr-1" />Redeem
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {totalPages > 1 && (
            <div className="flex items-center justify-between text-xs text-neutral-400">
              <span>Page {guestPage} of {totalPages}</span>
              <div className="flex gap-1">
                <button disabled={guestPage <= 1} onClick={() => setGuestPage(p => p - 1)}
                  className="rounded-lg border border-neutral-200 dark:border-neutral-800 px-2 py-1 disabled:opacity-40">Prev</button>
                <button disabled={guestPage >= totalPages} onClick={() => setGuestPage(p => p + 1)}
                  className="rounded-lg border border-neutral-200 dark:border-neutral-800 px-2 py-1 disabled:opacity-40">Next</button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Create Tier Modal */}
      {showTierModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm">
          <div className="bg-white dark:bg-neutral-950 rounded-2xl border border-neutral-200 dark:border-neutral-800 p-6 w-full max-w-lg mx-4 shadow-xl">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-bold">Create Loyalty Tier</h3>
              <button onClick={() => setShowTierModal(false)} className="p-1 hover:bg-neutral-100 dark:hover:bg-neutral-900 rounded-lg">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-3">
              <div>
                <label className="text-xs font-semibold text-neutral-400 uppercase tracking-wider">Name</label>
                <input value={tierForm.name} onChange={e => setTierForm(p => ({ ...p, name: e.target.value }))}
                  className="w-full bg-transparent border border-neutral-200 dark:border-neutral-800 rounded-lg px-3 py-2 text-sm mt-1" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-semibold text-neutral-400 uppercase tracking-wider">Level</label>
                  <input type="number" min={1} value={tierForm.tier_level} onChange={e => setTierForm(p => ({ ...p, tier_level: parseInt(e.target.value) || 1 }))}
                    className="w-full bg-transparent border border-neutral-200 dark:border-neutral-800 rounded-lg px-3 py-2 text-sm mt-1" />
                </div>
                <div>
                  <label className="text-xs font-semibold text-neutral-400 uppercase tracking-wider">Multiplier</label>
                  <input type="number" min={0.1} step={0.1} value={tierForm.multiplier} onChange={e => setTierForm(p => ({ ...p, multiplier: parseFloat(e.target.value) || 1 }))}
                    className="w-full bg-transparent border border-neutral-200 dark:border-neutral-800 rounded-lg px-3 py-2 text-sm mt-1" />
                </div>
                <div>
                  <label className="text-xs font-semibold text-neutral-400 uppercase tracking-wider">Min Points</label>
                  <input type="number" min={0} value={tierForm.min_points} onChange={e => setTierForm(p => ({ ...p, min_points: parseInt(e.target.value) || 0 }))}
                    className="w-full bg-transparent border border-neutral-200 dark:border-neutral-800 rounded-lg px-3 py-2 text-sm mt-1" />
                </div>
                <div>
                  <label className="text-xs font-semibold text-neutral-400 uppercase tracking-wider">Min Stays</label>
                  <input type="number" min={0} value={tierForm.min_stays} onChange={e => setTierForm(p => ({ ...p, min_stays: parseInt(e.target.value) || 0 }))}
                    className="w-full bg-transparent border border-neutral-200 dark:border-neutral-800 rounded-lg px-3 py-2 text-sm mt-1" />
                </div>
                <div>
                  <label className="text-xs font-semibold text-neutral-400 uppercase tracking-wider">Min Spend (₹)</label>
                  <input type="number" min={0} value={tierForm.min_spend} onChange={e => setTierForm(p => ({ ...p, min_spend: parseInt(e.target.value) || 0 }))}
                    className="w-full bg-transparent border border-neutral-200 dark:border-neutral-800 rounded-lg px-3 py-2 text-sm mt-1" />
                </div>
              </div>
              <div>
                <label className="text-xs font-semibold text-neutral-400 uppercase tracking-wider">Benefits (JSON)</label>
                <textarea value={tierForm.benefits} onChange={e => setTierForm(p => ({ ...p, benefits: e.target.value }))}
                  rows={3}
                  className="w-full bg-transparent border border-neutral-200 dark:border-neutral-800 rounded-lg px-3 py-2 text-sm mt-1 font-mono" />
              </div>
            </div>
            <div className="flex justify-end gap-2 mt-6">
              <button onClick={() => setShowTierModal(false)} className="rounded-lg border border-neutral-200 dark:border-neutral-800 px-4 py-2 text-xs font-semibold">Cancel</button>
              <button onClick={createTier} disabled={saving || !tierForm.name}
                className="rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 text-xs font-semibold disabled:opacity-50">
                {saving ? 'Creating...' : 'Create Tier'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Award Points Modal */}
      {showAwardModal && selectedGuest && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm">
          <div className="bg-white dark:bg-neutral-950 rounded-2xl border border-neutral-200 dark:border-neutral-800 p-6 w-full max-w-md mx-4 shadow-xl">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-bold">Award Points</h3>
              <button onClick={() => setShowAwardModal(false)} className="p-1 hover:bg-neutral-100 dark:hover:bg-neutral-900 rounded-lg">
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-sm text-neutral-500 mb-4">Awarding points to <span className="font-semibold text-neutral-900 dark:text-white">{selectedGuest.guest_name}</span></p>
            <div>
              <label className="text-xs font-semibold text-neutral-400 uppercase tracking-wider">Points</label>
              <input type="number" min={1} value={awardPoints} onChange={e => setAwardPoints(parseInt(e.target.value) || 0)}
                className="w-full bg-transparent border border-neutral-200 dark:border-neutral-800 rounded-lg px-3 py-2 text-sm mt-1" />
            </div>
            <div className="flex justify-end gap-2 mt-6">
              <button onClick={() => setShowAwardModal(false)} className="rounded-lg border border-neutral-200 dark:border-neutral-800 px-4 py-2 text-xs font-semibold">Cancel</button>
              <button onClick={awardPointsAction} disabled={saving || awardPoints <= 0}
                className="rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 text-xs font-semibold disabled:opacity-50">
                {saving ? 'Awarding...' : 'Award Points'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Redeem Points Modal */}
      {showRedeemModal && selectedGuest && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm">
          <div className="bg-white dark:bg-neutral-950 rounded-2xl border border-neutral-200 dark:border-neutral-800 p-6 w-full max-w-md mx-4 shadow-xl">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-bold">Redeem Points</h3>
              <button onClick={() => setShowRedeemModal(false)} className="p-1 hover:bg-neutral-100 dark:hover:bg-neutral-900 rounded-lg">
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-sm text-neutral-500 mb-4">
              Redeeming points for <span className="font-semibold text-neutral-900 dark:text-white">{selectedGuest.guest_name}</span>
              <br />Current balance: <span className="font-bold text-indigo-600">{selectedGuest.points_balance.toLocaleString()}</span>
            </p>
            <div className="space-y-3">
              <div>
                <label className="text-xs font-semibold text-neutral-400 uppercase tracking-wider">Points to Redeem</label>
                <input type="number" min={1} max={selectedGuest.points_balance} value={redeemAmount}
                  onChange={e => setRedeemAmount(parseInt(e.target.value) || 0)}
                  className="w-full bg-transparent border border-neutral-200 dark:border-neutral-800 rounded-lg px-3 py-2 text-sm mt-1" />
              </div>
              <div>
                <label className="text-xs font-semibold text-neutral-400 uppercase tracking-wider">Description</label>
                <input value={redeemDesc} onChange={e => setRedeemDesc(e.target.value)}
                  placeholder="e.g., Room upgrade, Free night..."
                  className="w-full bg-transparent border border-neutral-200 dark:border-neutral-800 rounded-lg px-3 py-2 text-sm mt-1" />
              </div>
            </div>
            <div className="flex justify-end gap-2 mt-6">
              <button onClick={() => setShowRedeemModal(false)} className="rounded-lg border border-neutral-200 dark:border-neutral-800 px-4 py-2 text-xs font-semibold">Cancel</button>
              <button onClick={redeemPointsAction} disabled={saving || redeemAmount <= 0 || redeemAmount > selectedGuest.points_balance}
                className="rounded-lg bg-amber-600 hover:bg-amber-700 text-white px-4 py-2 text-xs font-semibold disabled:opacity-50">
                {saving ? 'Redeeming...' : 'Redeem Points'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
