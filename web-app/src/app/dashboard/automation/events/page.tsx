'use client';

import React, { useState, useEffect } from 'react';
import { useSession } from 'next-auth/react';
import { Radio, Loader2, Search, RefreshCw, Activity, ArrowUpDown } from 'lucide-react';
import StatusBadge from '@/components/ui/StatusBadge';

interface EventItem {
  id: string;
  event_type: string;
  source: string;
  status: string;
  priority: number;
  correlation_id: string;
  created_at: string;
}

interface Subscription {
  id: string;
  name: string;
  event_type: string;
  destination_type: string;
  status: string;
  delivery_count: number;
  failure_count: number;
}

export default function EventsPage() {
  const { data: session } = useSession();
  const [events, setEvents] = useState<EventItem[]>([]);
  const [subscriptions, setSubscriptions] = useState<Subscription[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [tab, setTab] = useState<'events' | 'subscriptions' | 'dlq'>('events');
  const [dlqItems, setDlqItems] = useState<any[]>([]);

  const hotelId = (session?.user as any)?.hotel_id;

  const fetchData = async () => {
    if (!hotelId) return;
    try {
      const [eventsRes, subsRes, dlqRes] = await Promise.all([
        fetch(`/api/automation/events?hotel_id=${hotelId}`),
        fetch(`/api/automation/events/subscriptions?hotel_id=${hotelId}`),
        fetch(`/api/automation/events/dlq?hotel_id=${hotelId}`),
      ]);
      const [eventsData, subsData, dlqData] = await Promise.all([eventsRes.json(), subsRes.json(), dlqRes.json()]);
      if (eventsData.success) setEvents(eventsData.events);
      if (subsData.success) setSubscriptions(subsData.subscriptions);
      if (dlqData.success) setDlqItems(dlqData.items);
    } catch (err) { console.error(err);
    } finally { setLoading(false); }
  };

  useEffect(() => { fetchData(); }, [hotelId]);

  const retryDlq = async (id: string) => {
    await fetch('/api/automation/events/dlq', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ hotel_id: hotelId, id }),
    });
    fetchData();
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight">Event Bus</h1>
          <p className="text-xs text-neutral-500 mt-1">Domain events, subscriptions, and dead letter queue</p>
        </div>
        <button onClick={fetchData} className="rounded-xl p-2.5 border border-neutral-200 dark:border-neutral-800 hover:bg-neutral-50 dark:hover:bg-neutral-900"><RefreshCw className="h-4 w-4" /></button>
      </div>

      <div className="flex gap-4 border-b border-neutral-200 dark:border-neutral-800">
        {['events', 'subscriptions', 'dlq'].map(t => (
          <button key={t} onClick={() => setTab(t as any)} className={`pb-3 px-1 text-xs font-bold tracking-wider border-b-2 transition-colors ${tab === t ? 'border-neutral-900 dark:border-white text-neutral-900 dark:text-white' : 'border-transparent text-neutral-400 hover:text-neutral-600'}`}>
            {t === 'events' ? 'Events' : t === 'subscriptions' ? 'Subscriptions' : 'Dead Letter Queue'} {t === 'dlq' && dlqItems.length > 0 && <span className="ml-1 bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-400 px-1.5 py-0.5 rounded text-[9px]">{dlqItems.length}</span>}
          </button>
        ))}
      </div>

      {loading ? <div className="flex h-64 items-center justify-center"><Loader2 className="h-6 w-6 animate-spin text-neutral-400" /></div> : (
        <>
          {tab === 'events' && (
            <div className="grid gap-3">
              {events.slice(0, 50).map(ev => (
                <div key={ev.id} className="p-4 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 shadow-sm">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <Activity className="h-4 w-4 text-neutral-400" />
                      <div>
                        <span className="font-bold text-sm">{ev.event_type}</span>
                        <span className="text-[10px] text-neutral-400 ml-2 font-mono">from {ev.source}</span>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <StatusBadge variant={ev.status === 'delivered' ? 'success' : ev.status === 'failed' ? 'error' : 'warning'}>{ev.status}</StatusBadge>
                      <span className="text-[10px] text-neutral-400 font-mono">{new Date(ev.created_at).toLocaleString()}</span>
                    </div>
                  </div>
                  {ev.correlation_id && <p className="text-[10px] text-neutral-500 font-mono mt-1">Correlation: {ev.correlation_id}</p>}
                </div>
              ))}
              {events.length === 0 && <p className="text-sm text-neutral-400 text-center py-12">No events yet</p>}
            </div>
          )}

          {tab === 'subscriptions' && (
            <div className="grid gap-3">
              {subscriptions.map(sub => (
                <div key={sub.id} className="p-4 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 shadow-sm">
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="flex items-center gap-3">
                        <h3 className="font-bold text-sm">{sub.name}</h3>
                        <StatusBadge variant={sub.status === 'active' ? 'success' : sub.status === 'error' ? 'error' : 'warning'}>{sub.status}</StatusBadge>
                      </div>
                      <div className="flex items-center gap-4 text-[10px] text-neutral-400 font-mono mt-1">
                        <span>Event: {sub.event_type}</span>
                        <span>Destination: {sub.destination_type}</span>
                        <span>Deliveries: {sub.delivery_count}</span>
                        <span className={sub.failure_count > 0 ? 'text-rose-600' : ''}>Failures: {sub.failure_count}</span>
                      </div>
                    </div>
                  </div>
                </div>
              ))}
              {subscriptions.length === 0 && <p className="text-sm text-neutral-400 text-center py-12">No subscriptions</p>}
            </div>
          )}

          {tab === 'dlq' && (
            <div className="grid gap-3">
              {dlqItems.map(item => (
                <div key={item.id} className="p-4 rounded-2xl border border-rose-200 dark:border-rose-900/30 bg-white dark:bg-neutral-950 shadow-sm">
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="flex items-center gap-3">
                        <span className="font-bold text-sm">{item.event_type}</span>
                        <StatusBadge variant="error">DLQ</StatusBadge>
                      </div>
                      <p className="text-[10px] text-neutral-400 font-mono mt-1">Error: {item.error_message}</p>
                      <p className="text-[10px] text-neutral-400 mt-1">Retries: {item.retry_count}/{item.max_retries}</p>
                    </div>
                    <button onClick={() => retryDlq(item.id)} className="rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-1.5 text-xs font-semibold">Retry</button>
                  </div>
                </div>
              ))}
              {dlqItems.length === 0 && <p className="text-sm text-neutral-400 text-center py-12">No dead letter items</p>}
            </div>
          )}
        </>
      )}
    </div>
  );
}
