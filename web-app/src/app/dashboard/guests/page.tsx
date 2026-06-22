'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { useSession } from 'next-auth/react';
import { useRouter } from 'next/navigation';
import {
  Users, Search, Filter, User, Phone, Mail, Calendar,
  MessageSquare, ArrowUpRight, Loader2, RefreshCw,
  ChevronLeft, ChevronRight, Plus
} from 'lucide-react';

interface Guest {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  created_at: string;
  total_bookings?: number;
  total_conversations?: number;
  last_activity?: string;
}

const PAGE_SIZE = 20;

export default function GuestsPage() {
  const { data: session } = useSession();
  const router = useRouter();

  const [guests, setGuests] = useState<Guest[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [sortBy, setSortBy] = useState<'newest' | 'name' | 'bookings'>('newest');

  const hotelId = (session?.user as any)?.hotel_id;

  const fetchGuests = useCallback(async () => {
    if (!hotelId) return;
    try {
      const res = await fetch(`/api/guests?hotel_id=${hotelId}`);
      const data = await res.json();
      if (data.success) setGuests(data.guests || []);
    } catch (err) {
      console.error('[Guests] Fetch failed:', err);
    } finally {
      setLoading(false);
    }
  }, [hotelId]);

  useEffect(() => {
    fetchGuests();
  }, [fetchGuests]);

  const getInitials = (name: string) => name.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2);

  const formatDate = (dateStr: string) => {
    return new Date(dateStr).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
  };

  // Filter
  const filtered = guests.filter(g => {
    const q = search.toLowerCase();
    return !search ||
      g.name.toLowerCase().includes(q) ||
      (g.phone && g.phone.includes(q)) ||
      (g.email && g.email.toLowerCase().includes(q));
  });

  // Sort
  const sorted = [...filtered].sort((a, b) => {
    if (sortBy === 'newest') return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
    if (sortBy === 'name') return a.name.localeCompare(b.name);
    if (sortBy === 'bookings') return (b.total_bookings || 0) - (a.total_bookings || 0);
    return 0;
  });

  const paginated = sorted.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const totalPages = Math.ceil(sorted.length / PAGE_SIZE);

  // Avatar colors
  const AVATAR_COLORS = [
    'bg-indigo-100 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300',
    'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300',
    'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300',
    'bg-pink-100 text-pink-700 dark:bg-pink-950 dark:text-pink-300',
    'bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300',
  ];
  const avatarColor = (name: string) => AVATAR_COLORS[name.charCodeAt(0) % AVATAR_COLORS.length];

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between border-b border-neutral-200 dark:border-neutral-800 pb-5">
        <div>
          <h1 className="text-xl font-bold tracking-tight">Guest CRM</h1>
          <p className="text-xs text-neutral-500 mt-0.5">Manage guest profiles, booking history, and conversation records.</p>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={fetchGuests} className="rounded-lg border border-neutral-200 dark:border-neutral-800 p-2 hover:bg-neutral-50 dark:hover:bg-neutral-900 transition-colors">
            <RefreshCw className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Stats */}
      <div className="grid gap-3 sm:grid-cols-3">
        {[
          { label: 'Total Guests', value: guests.length, icon: <Users className="h-4 w-4" />, color: 'text-indigo-600 dark:text-indigo-400' },
          { label: 'Returning Guests', value: guests.filter(g => (g.total_bookings || 0) > 1).length, icon: <ArrowUpRight className="h-4 w-4" />, color: 'text-emerald-600 dark:text-emerald-400' },
          { label: 'New This Month', value: guests.filter(g => new Date(g.created_at) > new Date(Date.now() - 30 * 86400000)).length, icon: <Calendar className="h-4 w-4" />, color: 'text-amber-600 dark:text-amber-400' },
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
            placeholder="Search by name, phone, or email…"
            value={search}
            onChange={e => { setSearch(e.target.value); setPage(1); }}
            className="w-full bg-transparent pl-9 pr-4 py-2 text-sm border border-neutral-200 dark:border-neutral-800 rounded-lg focus:outline-none focus:ring-1 focus:ring-neutral-400"
          />
        </div>
        <div className="flex items-center gap-2">
          <Filter className="h-4 w-4 text-neutral-400 flex-shrink-0" />
          <select
            value={sortBy}
            onChange={e => setSortBy(e.target.value as any)}
            className="bg-transparent border border-neutral-200 dark:border-neutral-800 rounded-lg text-sm px-3 py-2 focus:outline-none"
          >
            <option value="newest">Newest First</option>
            <option value="name">Name A–Z</option>
            <option value="bookings">Most Bookings</option>
          </select>
        </div>
      </div>

      {/* Guest Grid / List */}
      {loading ? (
        <div className="flex h-48 items-center justify-center">
          <Loader2 className="h-5 w-5 animate-spin text-neutral-400" />
          <span className="ml-2 text-sm text-neutral-500">Loading guests…</span>
        </div>
      ) : paginated.length === 0 ? (
        <div className="flex flex-col items-center justify-center h-48 gap-3 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950">
          <Users className="h-8 w-8 text-neutral-300" />
          <p className="text-sm text-neutral-500">
            {search ? 'No guests match your search' : 'No guests yet. Guests are created automatically when they chat with your hotel.'}
          </p>
        </div>
      ) : (
        <>
          <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 shadow-xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-neutral-200 dark:border-neutral-800 bg-neutral-50/50 dark:bg-neutral-900/30 text-neutral-400">
                    <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Guest</th>
                    <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Contact</th>
                    <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Bookings</th>
                    <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Conversations</th>
                    <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Registered</th>
                    <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100 dark:divide-neutral-900">
                  {paginated.map((guest, idx) => (
                    <tr
                      key={guest.id}
                      className="hover:bg-neutral-50/50 dark:hover:bg-neutral-900/20 transition-colors cursor-pointer"
                      onClick={() => router.push(`/dashboard/guests/${guest.id}`)}
                    >
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          <div className={`flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full text-xs font-bold ${avatarColor(guest.name)}`}>
                            {getInitials(guest.name)}
                          </div>
                          <div>
                            <div className="font-semibold text-neutral-900 dark:text-white text-sm">{guest.name}</div>
                            <div className="text-[10px] text-neutral-400 font-mono mt-0.5">ID: {guest.id.slice(0, 8)}…</div>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="space-y-1">
                          {guest.phone && (
                            <div className="flex items-center gap-1 text-neutral-600 dark:text-neutral-400 font-mono text-[11px]">
                              <Phone className="h-3 w-3 text-neutral-400" />{guest.phone}
                            </div>
                          )}
                          {guest.email && (
                            <div className="flex items-center gap-1 text-neutral-600 dark:text-neutral-400 text-[11px]">
                              <Mail className="h-3 w-3 text-neutral-400" />{guest.email}
                            </div>
                          )}
                          {!guest.phone && !guest.email && <span className="text-neutral-400 text-[11px]">—</span>}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1.5">
                          <Calendar className="h-3.5 w-3.5 text-indigo-400" />
                          <span className="font-bold text-neutral-700 dark:text-neutral-300">{guest.total_bookings || 0}</span>
                          <span className="text-neutral-400">stay{(guest.total_bookings || 0) !== 1 ? 's' : ''}</span>
                        </div>
                        {(guest.total_bookings || 0) > 1 && (
                          <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-semibold">Returning guest</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1.5">
                          <MessageSquare className="h-3.5 w-3.5 text-indigo-400" />
                          <span className="font-bold text-neutral-700 dark:text-neutral-300">{guest.total_conversations || 0}</span>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-neutral-500 font-mono text-[11px]">{formatDate(guest.created_at)}</td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1.5" onClick={e => e.stopPropagation()}>
                          <button
                            onClick={() => router.push(`/dashboard/guests/${guest.id}`)}
                            className="inline-flex items-center gap-1 rounded-lg border border-neutral-200 dark:border-neutral-800 hover:bg-neutral-50 dark:hover:bg-neutral-900 px-2.5 py-1 text-[11px] font-semibold transition-colors"
                          >
                            View Profile <ArrowUpRight className="h-3 w-3" />
                          </button>
                          <button
                            onClick={() => router.push(`/dashboard/bookings/calendar?guest_id=${guest.id}`)}
                            className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white px-2.5 py-1 text-[11px] font-semibold transition-colors"
                          >
                            <Plus className="h-3 w-3" /> Book
                          </button>
                        </div>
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
                  {((page - 1) * PAGE_SIZE) + 1}–{Math.min(page * PAGE_SIZE, sorted.length)} of {sorted.length} guests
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
