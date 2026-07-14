'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { useSession } from 'next-auth/react';
import { UtensilsCrossed, ClipboardList, Clock, CheckCircle2, AlertTriangle, Users, Plus } from 'lucide-react';
import StatusBadge from '@/components/ui/StatusBadge';
import { PageHeader, StatsCards, LoadingSkeleton, EmptyState, SectionCard, formatDateTime } from '@/components/operations/shared';

const ORDER_STATUS: Record<string, { label: string; variant: 'success' | 'warning' | 'error' | 'info' | 'neutral' | 'brand' }> = {
  pending: { label: 'Pending', variant: 'warning' },
  confirmed: { label: 'Confirmed', variant: 'info' },
  preparing: { label: 'Preparing', variant: 'brand' },
  ready: { label: 'Ready', variant: 'info' },
  served: { label: 'Served', variant: 'success' },
  completed: { label: 'Completed', variant: 'success' },
  cancelled: { label: 'Cancelled', variant: 'error' },
};

export default function RestaurantPage() {
  const { data: session } = useSession();
  const hotelId = (session?.user as any)?.hotel_id;
  const [orders, setOrders] = useState<any[]>([]);
  const [reservations, setReservations] = useState<any[]>([]);
  const [activeTab, setActiveTab] = useState<'orders' | 'reservations' | 'menu'>('orders');
  const [loading, setLoading] = useState(true);

  const fetchRestaurant = useCallback(async () => {
    if (!hotelId) return;
    setLoading(true);
    try {
      const [oRes, rRes] = await Promise.all([
        window.fetch(`/api/operations/restaurant/orders?hotel_id=${hotelId}`),
        window.fetch(`/api/operations/restaurant/reservations?hotel_id=${hotelId}`),
      ]);
      const o = await oRes.json();
      const r = await rRes.json();
      if (o.success) setOrders(o.data || []);
      if (r.success) setReservations(r.data || []);
    } catch (err) { console.error(err); }
    finally { setLoading(false); }
  }, [hotelId]);

  useEffect(() => { fetchRestaurant(); }, [fetchRestaurant]);

  const pendingOrders = orders.filter(o => o.status === 'pending' || o.status === 'confirmed');
  const preparing = orders.filter(o => o.status === 'preparing');
  const todayReservations = reservations.filter(r => r.reservation_date === new Date().toISOString().split('T')[0]);

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <PageHeader title="Restaurant POS" description="Manage orders, reservations, and menu items." onRefresh={fetchRestaurant} />

      <StatsCards cards={[
        { label: 'Pending Orders', value: pendingOrders.length, icon: <Clock className="h-4 w-4" />, color: 'text-amber-600 dark:text-amber-400' },
        { label: 'Preparing', value: preparing.length, icon: <UtensilsCrossed className="h-4 w-4" />, color: 'text-blue-600 dark:text-blue-400' },
        { label: "Today's Reservations", value: todayReservations.length, icon: <Users className="h-4 w-4" />, color: 'text-indigo-600 dark:text-indigo-400' },
        { label: 'Total Orders', value: orders.length, icon: <ClipboardList className="h-4 w-4" />, color: 'text-emerald-600 dark:text-emerald-400' },
      ]} />

      <div className="border-b border-neutral-200 dark:border-neutral-800">
        <nav className="flex space-x-6">
          {[
            { id: 'orders' as const, label: 'Orders', icon: <ClipboardList className="h-4 w-4" /> },
            { id: 'reservations' as const, label: 'Reservations', icon: <Users className="h-4 w-4" /> },
            { id: 'menu' as const, label: 'Menu', icon: <UtensilsCrossed className="h-4 w-4" /> },
          ].map((tab) => (
            <button key={tab.id} onClick={() => setActiveTab(tab.id)}
              className={`pb-3 px-1 text-xs font-bold tracking-wider transition-all duration-200 border-b-2 flex items-center gap-2 ${activeTab === tab.id ? 'border-neutral-900 dark:border-white text-neutral-900 dark:text-white' : 'border-transparent text-neutral-400'}`}>
              {tab.icon} {tab.label}
            </button>
          ))}
        </nav>
      </div>

      {activeTab === 'orders' && (
        loading ? <LoadingSkeleton /> : orders.length === 0 ? (
          <EmptyState icon={<ClipboardList className="h-8 w-8" />} title="No orders yet" />
        ) : (
          <SectionCard title="All Orders" icon={<ClipboardList className="h-3.5 w-3.5" />}>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead><tr className="border-b border-neutral-200 dark:border-neutral-800 bg-neutral-50/50 dark:bg-neutral-900/30 text-neutral-400">
                  <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">ID</th>
                  <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Type</th>
                  <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Status</th>
                  <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Items</th>
                  <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Total</th>
                  <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Payment</th>
                  <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Time</th>
                </tr></thead>
                <tbody className="divide-y divide-neutral-100 dark:divide-neutral-900">
                  {orders.map(o => (
                    <tr key={o.id} className="hover:bg-neutral-50/50 dark:hover:bg-neutral-900/20 transition-colors">
                      <td className="px-4 py-3 font-mono text-xs">#{o.id.slice(0,8)}</td>
                      <td className="px-4 py-3 capitalize">{o.order_type?.replace('_', ' ')}</td>
                      <td className="px-4 py-3"><StatusBadge variant={ORDER_STATUS[o.status]?.variant || 'neutral'}>{ORDER_STATUS[o.status]?.label || o.status}</StatusBadge></td>
                      <td className="px-4 py-3 font-mono">{o.items?.length || 0}</td>
                      <td className="px-4 py-3 font-semibold">₹{Number(o.total_amount).toFixed(2)}</td>
                      <td className="px-4 py-3 capitalize">{o.payment_status}</td>
                      <td className="px-4 py-3 text-neutral-400 font-mono text-[10px]">{formatDateTime(o.created_at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </SectionCard>
        )
      )}

      {activeTab === 'reservations' && (
        <SectionCard title="Restaurant Reservations" icon={<Users className="h-3.5 w-3.5" />}>
          {loading ? <LoadingSkeleton /> : reservations.length === 0 ? (
            <EmptyState icon={<Users className="h-8 w-8" />} title="No reservations" />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead><tr className="border-b border-neutral-200 dark:border-neutral-800 bg-neutral-50/50 dark:bg-neutral-900/30 text-neutral-400">
                  <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Guest</th>
                  <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Party</th>
                  <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Date</th>
                  <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Time</th>
                  <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Table</th>
                  <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Status</th>
                </tr></thead>
                <tbody className="divide-y divide-neutral-100 dark:divide-neutral-900">
                  {reservations.map(r => (
                    <tr key={r.id} className="hover:bg-neutral-50/50 dark:hover:bg-neutral-900/20 transition-colors">
                      <td className="px-4 py-3 font-semibold text-neutral-900 dark:text-white">{r.guest_name}</td>
                      <td className="px-4 py-3">{r.party_size}</td>
                      <td className="px-4 py-3 text-neutral-500">{r.reservation_date}</td>
                      <td className="px-4 py-3 font-mono">{r.reservation_time?.slice(0,5)}</td>
                      <td className="px-4 py-3">{r.table_number || '—'}</td>
                      <td className="px-4 py-3"><StatusBadge variant={r.status === 'confirmed' ? 'success' : r.status === 'cancelled' ? 'error' : 'neutral'}>{r.status}</StatusBadge></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </SectionCard>
      )}

      {activeTab === 'menu' && <MenuTab hotelId={hotelId} />}
    </div>
  );
}

function MenuTab({ hotelId }: { hotelId: string }) {
  const [menus, setMenus] = useState<any[]>([]);
  const [items, setItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!hotelId) return;
    Promise.all([
      fetch(`/api/operations/restaurant/menus?hotel_id=${hotelId}`).then(r => r.json()),
      fetch(`/api/operations/restaurant/items?hotel_id=${hotelId}`).then(r => r.json()),
    ]).then(([m, i]) => {
      if (m.success) setMenus(m.data);
      if (i.success) setItems(i.data);
    }).finally(() => setLoading(false));
  }, [hotelId]);

  if (loading) return <LoadingSkeleton />;

  return (
    <div className="grid gap-4 md:grid-cols-2">
      {menus.map(menu => (
        <div key={menu.id} className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-4">
          <h3 className="text-sm font-bold text-neutral-900 dark:text-white mb-1">{menu.name}</h3>
          <p className="text-[10px] text-neutral-400 mb-3 capitalize">{menu.category}</p>
          <div className="space-y-2">
            {items.filter(i => i.menu_id === menu.id).map(item => (
              <div key={item.id} className="flex items-center justify-between py-1.5 border-b border-neutral-100 dark:border-neutral-900 last:border-0">
                <div>
                  <div className="text-xs font-semibold text-neutral-900 dark:text-white">{item.name}</div>
                  {item.description && <div className="text-[10px] text-neutral-400">{item.description}</div>}
                </div>
                <div className="text-xs font-bold">₹{Number(item.price).toFixed(2)}</div>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
