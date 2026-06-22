'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { useSession } from 'next-auth/react';
import { useRouter } from 'next/navigation';
import {
  Calendar, Search, Filter, Plus, ArrowUpRight, User, Phone,
  CheckCircle2, Clock, XCircle, AlertTriangle, ChevronLeft, ChevronRight,
  RefreshCw, Loader2, Download, Eye, MoreVertical
} from 'lucide-react';

interface Booking {
  id: string;
  guest_id: string;
  room_id: string;
  booking_reference: string;
  check_in: string;
  check_out: string;
  status: 'pending' | 'confirmed' | 'checked_in' | 'checked_out' | 'cancelled' | 'no_show';
  subtotal: string;
  tax_amount: string;
  discount_amount: string;
  total_amount: string;
  payment_status: 'pending' | 'paid' | 'partially_refunded' | 'refunded' | 'failed';
  source: string;
  guest_name: string;
  guest_phone: string;
  room_number: string;
  created_at: string;
}

const STATUS_CONFIG: Record<string, { label: string; classes: string; icon: React.ReactNode }> = {
  pending: { label: 'Pending', classes: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/30 dark:text-amber-300 dark:border-amber-800/60', icon: <Clock className="h-3 w-3" /> },
  confirmed: { label: 'Confirmed', classes: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/30 dark:text-emerald-300 dark:border-emerald-800/60', icon: <CheckCircle2 className="h-3 w-3" /> },
  checked_in: { label: 'Checked In', classes: 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/30 dark:text-blue-300 dark:border-blue-800/60', icon: <CheckCircle2 className="h-3 w-3" /> },
  checked_out: { label: 'Checked Out', classes: 'bg-neutral-100 text-neutral-500 border-neutral-200 dark:bg-neutral-900/60 dark:text-neutral-400 dark:border-neutral-800/60', icon: <CheckCircle2 className="h-3 w-3" /> },
  cancelled: { label: 'Cancelled', classes: 'bg-red-50 text-red-600 border-red-200 dark:bg-red-950/30 dark:text-red-400 dark:border-red-800/60', icon: <XCircle className="h-3 w-3" /> },
  no_show: { label: 'No Show', classes: 'bg-rose-50 text-rose-600 border-rose-200 dark:bg-rose-950/30 dark:text-rose-400 dark:border-rose-800/60', icon: <AlertTriangle className="h-3 w-3" /> },
};

const PAYMENT_CONFIG: Record<string, { label: string; classes: string }> = {
  pending: { label: 'Pending', classes: 'text-amber-600 dark:text-amber-400' },
  paid: { label: 'Paid', classes: 'text-emerald-600 dark:text-emerald-400' },
  partially_refunded: { label: 'Part Refunded', classes: 'text-orange-500' },
  refunded: { label: 'Refunded', classes: 'text-blue-500' },
  failed: { label: 'Failed', classes: 'text-red-500' },
};

const SOURCE_LABELS: Record<string, string> = {
  website: 'Website', whatsapp: 'WhatsApp', staff: 'Staff',
  walk_in: 'Walk-in', phone_call: 'Phone', ota: 'OTA',
};

export default function BookingsPage() {
  const { data: session } = useSession();
  const router = useRouter();

  const [bookings, setBookings] = useState<Booking[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [page, setPage] = useState(1);
  const [transitioning, setTransitioning] = useState<string | null>(null);
  const PAGE_SIZE = 15;

  const hotelId = (session?.user as any)?.hotel_id;
  const userRole = (session?.user as any)?.role || 'Staff';

  const fetchBookings = useCallback(async () => {
    if (!hotelId) return;
    try {
      const res = await fetch(`/api/bookings?hotel_id=${hotelId}`);
      const data = await res.json();
      if (data.success) setBookings(data.bookings || []);
    } catch (err) {
      console.error('[Bookings] Fetch failed:', err);
    } finally {
      setLoading(false);
    }
  }, [hotelId]);

  useEffect(() => {
    fetchBookings();
    const interval = setInterval(fetchBookings, 30000);
    return () => clearInterval(interval);
  }, [fetchBookings]);

  const handleStatusTransition = async (bookingId: string, newStatus: string) => {
    setTransitioning(bookingId);
    try {
      const res = await fetch(`/api/bookings/${bookingId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ hotel_id: hotelId, status: newStatus }),
      });
      if (res.ok) await fetchBookings();
    } catch (err) {
      console.error('[Bookings] Status update failed:', err);
    } finally {
      setTransitioning(null);
    }
  };

  // Filter + search
  const filtered = bookings.filter(b => {
    const q = search.toLowerCase();
    const matchSearch = !search ||
      b.guest_name.toLowerCase().includes(q) ||
      b.booking_reference.toLowerCase().includes(q) ||
      b.room_number?.includes(q) ||
      (b.guest_phone && b.guest_phone.includes(q));
    const matchStatus = statusFilter === 'all' || b.status === statusFilter;
    return matchSearch && matchStatus;
  });

  // Sort: most recent first
  const sorted = [...filtered].sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  const paginated = sorted.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const totalPages = Math.ceil(sorted.length / PAGE_SIZE);

  // Stats
  const stats = {
    total: bookings.length,
    active: bookings.filter(b => ['confirmed', 'checked_in'].includes(b.status)).length,
    revenue: bookings.filter(b => b.payment_status === 'paid').reduce((sum, b) => sum + parseFloat(b.total_amount || '0'), 0),
    today: bookings.filter(b => b.check_in === new Date().toISOString().slice(0, 10)).length,
  };

  const formatCurrency = (n: number) => `₹${n.toLocaleString('en-IN', { minimumFractionDigits: 0 })}`;
  const nights = (ci: string, co: string) => Math.max(1, Math.ceil((new Date(co).getTime() - new Date(ci).getTime()) / 86400000));

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between border-b border-neutral-200 dark:border-neutral-800 pb-5">
        <div>
          <h1 className="text-xl font-bold tracking-tight">Reservations</h1>
          <p className="text-xs text-neutral-500 mt-0.5">All booking records, status management, and guest check-in workflow.</p>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={fetchBookings} className="rounded-lg border border-neutral-200 dark:border-neutral-800 p-2 hover:bg-neutral-50 dark:hover:bg-neutral-900 transition-colors">
            <RefreshCw className="h-4 w-4" />
          </button>
          <button
            onClick={() => router.push('/dashboard/bookings/calendar')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 hover:bg-neutral-50 px-3.5 py-2 text-xs font-semibold transition-colors"
          >
            <Calendar className="h-3.5 w-3.5" />
            Calendar View
          </button>
          <button
            onClick={() => router.push('/dashboard/bookings/calendar')}
            className="inline-flex items-center gap-1.5 rounded-lg bg-neutral-900 dark:bg-white text-white dark:text-neutral-950 hover:bg-neutral-800 dark:hover:bg-neutral-100 px-3.5 py-2 text-xs font-bold transition-colors"
          >
            <Plus className="h-3.5 w-3.5" />
            New Booking
          </button>
        </div>
      </div>

      {/* Stats Cards */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { label: 'Total Bookings', value: stats.total, sub: 'All time', icon: <Calendar className="h-4 w-4" />, color: 'text-indigo-600 dark:text-indigo-400' },
          { label: 'Active Reservations', value: stats.active, sub: 'Confirmed + Checked In', icon: <CheckCircle2 className="h-4 w-4" />, color: 'text-emerald-600 dark:text-emerald-400' },
          { label: "Today's Arrivals", value: stats.today, sub: new Date().toLocaleDateString('en-IN', { weekday: 'long' }), icon: <User className="h-4 w-4" />, color: 'text-blue-600 dark:text-blue-400' },
          { label: 'Collected Revenue', value: formatCurrency(stats.revenue), sub: 'From paid bookings', icon: <ArrowUpRight className="h-4 w-4" />, color: 'text-amber-600 dark:text-amber-400' },
        ].map((card, i) => (
          <div key={i} className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-4 shadow-xs">
            <div className="flex items-center justify-between text-neutral-400 mb-2">
              <span className="text-[10px] font-semibold uppercase tracking-wider">{card.label}</span>
              <span className={card.color}>{card.icon}</span>
            </div>
            <div className={`text-xl font-bold ${card.color}`}>{card.value}</div>
            <div className="text-[10px] text-neutral-400 font-mono mt-1">{card.sub}</div>
          </div>
        ))}
      </div>

      {/* Filters */}
      <div className="flex flex-col gap-3 sm:flex-row bg-white dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl p-4">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-neutral-400" />
          <input
            type="text" placeholder="Search by guest name, reference, or room…"
            value={search} onChange={e => { setSearch(e.target.value); setPage(1); }}
            className="w-full bg-transparent pl-9 pr-4 py-2 text-sm border border-neutral-200 dark:border-neutral-800 rounded-lg focus:outline-none focus:ring-1 focus:ring-neutral-400"
          />
        </div>
        <div className="flex items-center gap-2">
          <Filter className="h-4 w-4 text-neutral-400 flex-shrink-0" />
          <select
            value={statusFilter}
            onChange={e => { setStatusFilter(e.target.value); setPage(1); }}
            className="bg-transparent border border-neutral-200 dark:border-neutral-800 rounded-lg text-sm px-3 py-2 focus:outline-none"
          >
            <option value="all">All Status</option>
            <option value="pending">Pending</option>
            <option value="confirmed">Confirmed</option>
            <option value="checked_in">Checked In</option>
            <option value="checked_out">Checked Out</option>
            <option value="cancelled">Cancelled</option>
            <option value="no_show">No Show</option>
          </select>
        </div>
      </div>

      {/* Table */}
      <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 shadow-xs overflow-hidden">
        {loading ? (
          <div className="flex h-48 items-center justify-center">
            <Loader2 className="h-5 w-5 animate-spin text-neutral-400" />
            <span className="ml-2 text-sm text-neutral-500">Loading reservations…</span>
          </div>
        ) : paginated.length === 0 ? (
          <div className="flex flex-col h-48 items-center justify-center gap-3">
            <Calendar className="h-8 w-8 text-neutral-300" />
            <p className="text-sm text-neutral-500">{search || statusFilter !== 'all' ? 'No bookings match your filters' : 'No bookings yet. Create the first one!'}</p>
            {!search && statusFilter === 'all' && (
              <button onClick={() => router.push('/dashboard/bookings/calendar')} className="text-xs text-indigo-600 dark:text-indigo-400 font-semibold hover:underline">
                → Open Booking Calendar
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-neutral-200 dark:border-neutral-800 bg-neutral-50/50 dark:bg-neutral-900/30 text-neutral-400">
                  <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Reference</th>
                  <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Guest</th>
                  <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Room</th>
                  <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Check-in</th>
                  <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Check-out</th>
                  <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Nights</th>
                  <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Amount</th>
                  <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Status</th>
                  <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Source</th>
                  <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 dark:divide-neutral-900">
                {paginated.map((booking) => {
                  const sc = STATUS_CONFIG[booking.status];
                  const pc = PAYMENT_CONFIG[booking.payment_status];
                  const isLoading = transitioning === booking.id;
                  return (
                    <tr key={booking.id} className="hover:bg-neutral-50/50 dark:hover:bg-neutral-900/20 transition-colors">
                      <td className="px-4 py-3">
                        <span className="font-mono font-bold text-neutral-700 dark:text-neutral-300 text-[11px]">{booking.booking_reference}</span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-semibold text-neutral-900 dark:text-white">{booking.guest_name}</div>
                        <div className="text-[10px] text-neutral-400 font-mono flex items-center gap-1 mt-0.5">
                          <Phone className="h-2.5 w-2.5" />{booking.guest_phone || '—'}
                        </div>
                      </td>
                      <td className="px-4 py-3 font-semibold text-neutral-700 dark:text-neutral-300">
                        {booking.room_number ? `Room ${booking.room_number}` : '—'}
                      </td>
                      <td className="px-4 py-3 font-mono text-neutral-700 dark:text-neutral-300">{booking.check_in}</td>
                      <td className="px-4 py-3 font-mono text-neutral-700 dark:text-neutral-300">{booking.check_out}</td>
                      <td className="px-4 py-3 text-center font-bold text-neutral-700 dark:text-neutral-300">{nights(booking.check_in, booking.check_out)}</td>
                      <td className="px-4 py-3">
                        <div className="font-bold text-neutral-900 dark:text-white">₹{parseFloat(booking.total_amount).toLocaleString('en-IN')}</div>
                        <div className={`text-[10px] font-semibold mt-0.5 ${pc?.classes}`}>{pc?.label}</div>
                      </td>
                      <td className="px-4 py-3">
                        <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold border ${sc?.classes}`}>
                          {sc?.icon}{sc?.label}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-neutral-500 capitalize">{SOURCE_LABELS[booking.source] || booking.source}</td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1">
                          {/* Status transitions */}
                          {booking.status === 'pending' && (
                            <button
                              onClick={() => handleStatusTransition(booking.id, 'confirmed')}
                              disabled={isLoading}
                              className="rounded-md bg-emerald-600 hover:bg-emerald-700 text-white px-2 py-1 text-[10px] font-bold transition-colors disabled:opacity-50"
                            >
                              {isLoading ? <Loader2 className="h-3 w-3 animate-spin" /> : 'Confirm'}
                            </button>
                          )}
                          {booking.status === 'confirmed' && (
                            <button
                              onClick={() => handleStatusTransition(booking.id, 'checked_in')}
                              disabled={isLoading}
                              className="rounded-md bg-blue-600 hover:bg-blue-700 text-white px-2 py-1 text-[10px] font-bold transition-colors disabled:opacity-50"
                            >
                              Check In
                            </button>
                          )}
                          {booking.status === 'checked_in' && (
                            <button
                              onClick={() => handleStatusTransition(booking.id, 'checked_out')}
                              disabled={isLoading}
                              className="rounded-md bg-neutral-700 hover:bg-neutral-800 text-white px-2 py-1 text-[10px] font-bold transition-colors disabled:opacity-50"
                            >
                              Check Out
                            </button>
                          )}
                          <button
                            onClick={() => router.push('/dashboard/bookings/calendar')}
                            title="View in calendar"
                            className="rounded-md border border-neutral-200 dark:border-neutral-800 hover:bg-neutral-50 dark:hover:bg-neutral-900 p-1 transition-colors"
                          >
                            <Calendar className="h-3.5 w-3.5 text-neutral-400" />
                          </button>
                          <button
                            onClick={() => router.push(`/dashboard/guests/${booking.guest_id}`)}
                            title="Guest profile"
                            className="rounded-md border border-neutral-200 dark:border-neutral-800 hover:bg-neutral-50 dark:hover:bg-neutral-900 p-1 transition-colors"
                          >
                            <User className="h-3.5 w-3.5 text-neutral-400" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="flex items-center justify-between border-t border-neutral-200 dark:border-neutral-800 px-4 py-3">
            <span className="text-[11px] text-neutral-400 font-mono">
              Showing {((page - 1) * PAGE_SIZE) + 1}–{Math.min(page * PAGE_SIZE, sorted.length)} of {sorted.length} bookings
            </span>
            <div className="flex items-center gap-1">
              <button
                onClick={() => setPage(p => Math.max(1, p - 1))}
                disabled={page === 1}
                className="rounded-lg border border-neutral-200 dark:border-neutral-800 p-1.5 hover:bg-neutral-50 dark:hover:bg-neutral-900 disabled:opacity-40 transition-colors"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <span className="text-xs font-semibold px-3 text-neutral-700 dark:text-neutral-300">{page} / {totalPages}</span>
              <button
                onClick={() => setPage(p => Math.min(totalPages, p + 1))}
                disabled={page === totalPages}
                className="rounded-lg border border-neutral-200 dark:border-neutral-800 p-1.5 hover:bg-neutral-50 dark:hover:bg-neutral-900 disabled:opacity-40 transition-colors"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
