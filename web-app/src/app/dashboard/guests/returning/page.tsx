'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { useSession } from 'next-auth/react';
import {
  Users, RefreshCw, Loader2, Search, Filter,
  Calendar, Star, Phone, Mail, Crown,
  ArrowUpRight, ChevronLeft, ChevronRight,
  Utensils, Bed, Globe, MessageSquare, Tag
} from 'lucide-react';

interface ReturningGuest {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  created_at: string;
  stays_count: number;
  last_stay_date: string | null;
  total_spend: number;
  preferred_room: string | null;
  food_preferences: string[];
  language_preference: string;
  bed_type: string | null;
  special_requests: string | null;
  points_balance: number;
  tier_name: string | null;
  is_vip: boolean;
}

const PAGE_SIZE = 20;

export default function ReturningGuestsPage() {
  const { data: session } = useSession();
  const hotelId = (session?.user as any)?.hotel_id;

  const [guests, setGuests] = useState<ReturningGuest[]>([]);
  const [loading, setLoading] = useState(true);
  const [total, setTotal] = useState(0);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [minStays, setMinStays] = useState(2);
  const [vipOnly, setVipOnly] = useState(false);
  const [recencyDays, setRecencyDays] = useState(0);

  const fetchGuests = useCallback(async () => {
    if (!hotelId) return;
    setLoading(true);
    try {
      const params = new URLSearchParams({
        hotel_id: hotelId,
        min_stays: String(minStays),
        limit: String(PAGE_SIZE),
        offset: String((page - 1) * PAGE_SIZE),
      });
      if (search) params.set('search', search);
      if (vipOnly) params.set('vip_only', 'true');
      if (recencyDays > 0) params.set('recency_days', String(recencyDays));

      const res = await fetch(`/api/guests/returning?${params}`);
      const data = await res.json();
      if (data.success) {
        setGuests(data.guests);
        setTotal(data.total);
      }
    } catch (err) {
      console.error('[ReturningGuests] Fetch failed:', err);
    } finally {
      setLoading(false);
    }
  }, [hotelId, search, page, minStays, vipOnly, recencyDays]);

  useEffect(() => { fetchGuests(); }, [fetchGuests]);

  const formatDate = (dateStr: string | null) => {
    if (!dateStr) return '—';
    return new Date(dateStr).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
  };

  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(amount);
  };

  const totalPages = Math.ceil(total / PAGE_SIZE);

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between border-b border-neutral-200 dark:border-neutral-800 pb-5">
        <div>
          <h1 className="text-xl font-bold tracking-tight">Returning Guests</h1>
          <p className="text-xs text-neutral-500 mt-0.5">Guests with 2+ stays — preferences, history, and VIP status.</p>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={fetchGuests} className="rounded-lg border border-neutral-200 dark:border-neutral-800 p-2 hover:bg-neutral-50 dark:hover:bg-neutral-900 transition-colors">
            <RefreshCw className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Quick Stats */}
      <div className="grid gap-3 sm:grid-cols-4">
        {[
          { label: 'Returning Guests', value: total, icon: <Users className="h-4 w-4" />, color: 'text-indigo-600 dark:text-indigo-400' },
          { label: 'VIP Returning', value: guests.filter(g => g.is_vip).length, icon: <Crown className="h-4 w-4" />, color: 'text-amber-600 dark:text-amber-400' },
          { label: 'Avg Stays', value: guests.length ? (guests.reduce((s, g) => s + g.stays_count, 0) / guests.length).toFixed(1) : '0', icon: <Calendar className="h-4 w-4" />, color: 'text-emerald-600 dark:text-emerald-400' },
          { label: 'Total Spend', value: formatCurrency(guests.reduce((s, g) => s + g.total_spend, 0)), icon: <ArrowUpRight className="h-4 w-4" />, color: 'text-rose-600 dark:text-rose-400' },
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

      {/* Filters */}
      <div className="flex flex-col gap-3 sm:flex-row bg-white dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl p-4">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-neutral-400" />
          <input
            type="text"
            placeholder="Search returning guests..."
            value={search}
            onChange={e => { setSearch(e.target.value); setPage(1); }}
            className="w-full bg-transparent pl-9 pr-4 py-2 text-sm border border-neutral-200 dark:border-neutral-800 rounded-lg focus:outline-none focus:ring-1 focus:ring-neutral-400"
          />
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center gap-1 text-xs text-neutral-400">
            <Filter className="h-3.5 w-3.5" />
            <select value={minStays} onChange={e => { setMinStays(parseInt(e.target.value)); setPage(1); }}
              className="bg-transparent border border-neutral-200 dark:border-neutral-800 rounded-lg text-xs px-2 py-1.5">
              <option value={2}>2+ stays</option>
              <option value={3}>3+ stays</option>
              <option value={5}>5+ stays</option>
              <option value={10}>10+ stays</option>
            </select>
          </div>
          <div className="flex items-center gap-1 text-xs text-neutral-400">
            <Calendar className="h-3.5 w-3.5" />
            <select value={recencyDays} onChange={e => { setRecencyDays(parseInt(e.target.value)); setPage(1); }}
              className="bg-transparent border border-neutral-200 dark:border-neutral-800 rounded-lg text-xs px-2 py-1.5">
              <option value={0}>All time</option>
              <option value={30}>Last 30 days</option>
              <option value={90}>Last 90 days</option>
              <option value={180}>Last 180 days</option>
            </select>
          </div>
          <label className="flex items-center gap-1.5 text-xs text-neutral-400 cursor-pointer">
            <input type="checkbox" checked={vipOnly} onChange={e => { setVipOnly(e.target.checked); setPage(1); }}
              className="rounded border-neutral-300" />
            <Crown className="h-3 w-3 text-amber-500" /> VIP Only
          </label>
        </div>
      </div>

      {/* Guest Table */}
      {loading ? (
        <div className="flex h-48 items-center justify-center">
          <Loader2 className="h-5 w-5 animate-spin text-neutral-400" />
          <span className="ml-2 text-sm text-neutral-500">Loading returning guests…</span>
        </div>
      ) : guests.length === 0 ? (
        <div className="flex flex-col items-center justify-center h-48 gap-3 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950">
          <Users className="h-8 w-8 text-neutral-300" />
          <p className="text-sm text-neutral-500">No returning guests found matching your filters.</p>
        </div>
      ) : (
        <>
          <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 shadow-xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-neutral-200 dark:border-neutral-800 bg-neutral-50/50 dark:bg-neutral-900/30 text-neutral-400">
                    <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Guest</th>
                    <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Stays</th>
                    <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Last Stay</th>
                    <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Total Spend</th>
                    <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Status</th>
                    <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Preferences</th>
                    <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100 dark:divide-neutral-900">
                  {guests.map((guest) => (
                    <tr key={guest.id} className="hover:bg-neutral-50/50 dark:hover:bg-neutral-900/20 transition-colors">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          <div className={`flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                            guest.is_vip
                              ? 'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300'
                              : 'bg-indigo-100 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300'
                          }`}>
                            {guest.name.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2)}
                          </div>
                          <div>
                            <div className="font-semibold text-neutral-900 dark:text-white text-sm flex items-center gap-1.5">
                              {guest.name}
                              {guest.is_vip && <Crown className="h-3 w-3 text-amber-500" />}
                            </div>
                            <div className="flex items-center gap-2 text-[10px] text-neutral-400 mt-0.5">
                              {guest.phone && <span className="flex items-center gap-0.5"><Phone className="h-2.5 w-2.5" />{guest.phone}</span>}
                              {guest.email && <span className="flex items-center gap-0.5"><Mail className="h-2.5 w-2.5" />{guest.email}</span>}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <span className="font-bold text-neutral-900 dark:text-white">{guest.stays_count}</span>
                        <span className="text-neutral-400 ml-1">stays</span>
                      </td>
                      <td className="px-4 py-3 text-neutral-500 font-mono text-[11px]">{formatDate(guest.last_stay_date)}</td>
                      <td className="px-4 py-3 font-bold text-neutral-900 dark:text-white font-mono">{formatCurrency(guest.total_spend)}</td>
                      <td className="px-4 py-3">
                        <div className="flex flex-col gap-1">
                          {guest.is_vip && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 dark:bg-amber-950/30 px-2 py-0.5 text-[10px] font-bold text-amber-700 dark:text-amber-400 uppercase tracking-tight">
                              <Crown className="h-2.5 w-2.5" /> VIP
                            </span>
                          )}
                          {guest.tier_name && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 dark:bg-indigo-950/30 px-2 py-0.5 text-[10px] font-bold text-indigo-700 dark:text-indigo-400 uppercase tracking-tight">
                              <Star className="h-2.5 w-2.5" /> {guest.tier_name}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-col gap-1 max-w-[200px]">
                          {guest.preferred_room && (
                            <span className="flex items-center gap-1 text-[10px] text-neutral-500">
                              <Bed className="h-3 w-3 text-neutral-400" /> {guest.preferred_room}
                            </span>
                          )}
                          {guest.food_preferences.length > 0 && (
                            <span className="flex items-center gap-1 text-[10px] text-neutral-500">
                              <Utensils className="h-3 w-3 text-neutral-400" /> {guest.food_preferences.slice(0, 2).join(', ')}
                            </span>
                          )}
                          {guest.language_preference && (
                            <span className="flex items-center gap-1 text-[10px] text-neutral-500">
                              <Globe className="h-3 w-3 text-neutral-400" /> {guest.language_preference}
                            </span>
                          )}
                          {guest.special_requests && (
                            <span className="flex items-center gap-1 text-[10px] text-neutral-500 truncate">
                              <MessageSquare className="h-3 w-3 text-neutral-400" /> {guest.special_requests}
                            </span>
                          )}
                          {!guest.preferred_room && !guest.food_preferences.length && !guest.special_requests && (
                            <span className="text-neutral-400 text-[10px]">No preferences</span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <button className="inline-flex items-center gap-1 rounded-lg border border-neutral-200 dark:border-neutral-800 hover:bg-neutral-50 dark:hover:bg-neutral-900 px-2 py-1 text-[10px] font-semibold transition-colors">
                          View <ArrowUpRight className="h-3 w-3" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Pagination */}
            {totalPages > 1 && (
              <div className="flex items-center justify-between border-t border-neutral-200 dark:border-neutral-800 px-4 py-3">
                <span className="text-[11px] text-neutral-400 font-mono">
                  {((page - 1) * PAGE_SIZE) + 1}–{Math.min(page * PAGE_SIZE, total)} of {total} guests
                </span>
                <div className="flex items-center gap-1">
                  <button onClick={() => setPage(p => Math.max(1, p - 1))} disabled={page === 1}
                    className="rounded-lg border border-neutral-200 dark:border-neutral-800 p-1.5 hover:bg-neutral-50 dark:hover:bg-neutral-900 disabled:opacity-40 transition-colors">
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <span className="text-xs font-semibold px-3">{page} / {totalPages}</span>
                  <button onClick={() => setPage(p => Math.min(totalPages, p + 1))} disabled={page === totalPages}
                    className="rounded-lg border border-neutral-200 dark:border-neutral-800 p-1.5 hover:bg-neutral-50 dark:hover:bg-neutral-900 disabled:opacity-40 transition-colors">
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
