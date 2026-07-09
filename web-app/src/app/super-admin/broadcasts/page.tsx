'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import StatusBadge from '@/components/ui/StatusBadge';
import {
  Megaphone, Search, RefreshCw, Loader2, Plus, X, Send,
  Calendar, Clock, Mail, MessageSquare, Bell, Smartphone,
  BarChart3, CheckCircle, AlertCircle
} from 'lucide-react';

interface Broadcast {
  id: string; title: string; message: string; type: string;
  channels: string[]; status: string; target_filter: any;
  scheduled_at: string | null; sent_at: string | null;
  created_by_email: string; recipient_count: number; delivered_count: number;
  created_at: string;
}

const TYPE_STYLES: Record<string, string> = {
  info: 'bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300',
  warning: 'bg-yellow-100 text-yellow-700 dark:bg-yellow-950 dark:text-yellow-300',
  critical: 'bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300',
  maintenance: 'bg-purple-100 text-purple-700 dark:bg-purple-950 dark:text-purple-300',
  update: 'bg-green-100 text-green-700 dark:bg-green-950 dark:text-green-300',
  promotion: 'bg-pink-100 text-pink-700 dark:bg-pink-950 dark:text-pink-300',
};

const CHANNEL_ICONS: Record<string, React.ReactNode> = {
  email: <Mail className="h-3 w-3" />,
  whatsapp: <MessageSquare className="h-3 w-3" />,
  dashboard: <Bell className="h-3 w-3" />,
  push: <Smartphone className="h-3 w-3" />,
};

export default function BroadcastsPage() {
  const [broadcasts, setBroadcasts] = useState<Broadcast[]>([]);
  const [stats, setStats] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [createTitle, setCreateTitle] = useState('');
  const [createMessage, setCreateMessage] = useState('');
  const [createType, setCreateType] = useState('info');
  const [createChannels, setCreateChannels] = useState<string[]>(['dashboard']);
  const [scheduled, setScheduled] = useState(false);
  const [scheduleDate, setScheduleDate] = useState('');

  const fetchBroadcasts = useCallback(async () => {
    try {
      const res = await fetch('/api/super-admin/broadcasts');
      const data = await res.json();
      if (data.success) { setBroadcasts(data.broadcasts); setStats(data.stats); }
    } catch (err) { console.error('[Broadcasts]', err); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { fetchBroadcasts(); }, [fetchBroadcasts]);

  const handleAction = async (action: string, payload: any) => {
    try {
      const res = await fetch('/api/super-admin/broadcasts', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, ...payload }),
      });
      const data = await res.json();
      if (data.success) fetchBroadcasts();
    } catch (err) { console.error(err); }
  };

  const toggleChannel = (ch: string) => {
    setCreateChannels(prev => prev.includes(ch) ? prev.filter(c => c !== ch) : [...prev, ch]);
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <div className="flex items-center justify-between border-b border-neutral-200 dark:border-neutral-800 pb-5">
        <div>
          <h1 className="text-xl font-bold tracking-tight">Broadcasts</h1>
          <p className="text-xs text-neutral-500 mt-0.5">Send platform-wide announcements</p>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={fetchBroadcasts} className="rounded-lg border border-neutral-200 dark:border-neutral-800 p-2 hover:bg-neutral-50 dark:hover:bg-neutral-900">
            <RefreshCw className="h-4 w-4" />
          </button>
          <button onClick={() => setShowCreate(true)} className="rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white px-3 py-2 text-xs font-semibold flex items-center gap-1.5">
            <Plus className="h-3.5 w-3.5" /> New Broadcast
          </button>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-4">
        {[
          { label: 'Total', value: stats?.total || 0, color: 'text-blue-500', icon: Megaphone },
          { label: 'Drafts', value: stats?.draft_count || 0, color: 'text-yellow-500', icon: Clock },
          { label: 'Scheduled', value: stats?.scheduled_count || 0, color: 'text-purple-500', icon: Calendar },
          { label: 'Sent', value: stats?.sent_count || 0, color: 'text-green-500', icon: CheckCircle },
        ].map((card, i) => (
          <div key={i} className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-4 shadow-xs">
            <div className="flex items-center justify-between text-neutral-400 mb-2">
              <span className="text-[10px] font-semibold uppercase tracking-wider">{card.label}</span>
              <card.icon className={`h-4 w-4 ${card.color}`} />
            </div>
            <div className={`text-2xl font-bold ${card.color}`}>{card.value}</div>
          </div>
        ))}
      </div>

      {loading ? (
        <div className="flex h-48 items-center justify-center"><Loader2 className="h-5 w-5 animate-spin text-neutral-400" /></div>
      ) : broadcasts.length === 0 ? (
        <div className="flex flex-col items-center justify-center h-48 gap-3 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950">
          <Megaphone className="h-8 w-8 text-neutral-300" />
          <p className="text-sm text-neutral-500">No broadcasts yet</p>
        </div>
      ) : (
        <div className="space-y-3">
          {broadcasts.map((bc) => (
            <div key={bc.id} className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-5 shadow-xs">
              <div className="flex items-start justify-between">
                <div className="flex items-start gap-3 flex-1">
                  <div className={`flex h-8 w-8 items-center justify-center rounded-full text-xs font-bold ${TYPE_STYLES[bc.type] || 'bg-neutral-100 text-neutral-600'}`}>
                    {bc.type === 'critical' ? <AlertCircle className="h-4 w-4" /> : <Megaphone className="h-4 w-4" />}
                  </div>
                  <div className="flex-1">
                    <div className="flex items-center gap-2">
                      <h3 className="text-sm font-semibold text-neutral-900 dark:text-white">{bc.title}</h3>
                      <StatusBadge variant={bc.status === 'sent' ? 'success' : bc.status === 'scheduled' ? 'info' : 'warning'}>{bc.status}</StatusBadge>
                    </div>
                    <p className="text-xs text-neutral-500 mt-1 line-clamp-2">{bc.message}</p>
                    <div className="flex items-center gap-3 mt-2 text-[10px] text-neutral-400">
                      <span className="flex items-center gap-1"><Calendar className="h-3 w-3" />{bc.scheduled_at ? new Date(bc.scheduled_at).toLocaleString() : new Date(bc.created_at).toLocaleDateString()}</span>
                      <span>{bc.recipient_count} recipients</span>
                      {bc.delivered_count > 0 && <span>{bc.delivered_count} delivered</span>}
                      <div className="flex items-center gap-1">{bc.channels?.map((ch: string) => <span key={ch} className="flex items-center gap-0.5 rounded-full bg-neutral-100 dark:bg-neutral-900 px-1.5 py-0.5">{CHANNEL_ICONS[ch]}{ch}</span>)}</div>
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 ml-4">
                  {bc.status === 'draft' && <button onClick={() => handleAction('send', { broadcast_id: bc.id })} className="rounded-lg bg-indigo-600 text-white px-2.5 py-1.5 text-[10px] font-semibold hover:bg-indigo-700 flex items-center gap-1"><Send className="h-3 w-3" /> Send</button>}
                  {bc.status === 'draft' && <button onClick={() => { setScheduled(true); setScheduleDate(''); setShowCreate(true); }} className="rounded-lg border border-neutral-200 dark:border-neutral-800 px-2.5 py-1.5 text-[10px] font-semibold">Schedule</button>}
                  {bc.status === 'scheduled' && <button onClick={() => handleAction('cancel', { broadcast_id: bc.id })} className="rounded-lg border border-red-200 text-red-600 px-2.5 py-1.5 text-[10px] font-semibold">Cancel</button>}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      <AnimatePresence>{showCreate && (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm"
          onClick={() => setShowCreate(false)}>
          <motion.div initial={{ scale: 0.95 }} animate={{ scale: 1 }} exit={{ scale: 0.95 }}
            className="bg-white dark:bg-neutral-950 rounded-2xl border border-neutral-200 dark:border-neutral-800 p-6 w-full max-w-lg mx-4 shadow-xl"
            onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-sm font-bold">New Broadcast</h3>
              <button onClick={() => setShowCreate(false)} className="p-1 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-900"><X className="h-4 w-4" /></button>
            </div>
            <div className="space-y-3">
              <div>
                <label className="text-[11px] font-semibold text-neutral-400 uppercase block mb-1">Title</label>
                <input type="text" value={createTitle} onChange={e => setCreateTitle(e.target.value)} className="w-full bg-transparent border border-neutral-200 dark:border-neutral-800 rounded-lg px-3 py-2 text-sm" placeholder="Broadcast title" />
              </div>
              <div>
                <label className="text-[11px] font-semibold text-neutral-400 uppercase block mb-1">Message</label>
                <textarea rows={3} value={createMessage} onChange={e => setCreateMessage(e.target.value)} className="w-full bg-transparent border border-neutral-200 dark:border-neutral-800 rounded-lg px-3 py-2 text-sm" placeholder="Your message..." />
              </div>
              <div className="flex gap-2">
                <div className="flex-1">
                  <label className="text-[11px] font-semibold text-neutral-400 uppercase block mb-1">Type</label>
                  <select value={createType} onChange={e => setCreateType(e.target.value)} className="w-full bg-transparent border border-neutral-200 dark:border-neutral-800 rounded-lg px-3 py-2 text-sm">
                    <option value="info">Info</option>
                    <option value="warning">Warning</option>
                    <option value="critical">Critical</option>
                    <option value="maintenance">Maintenance</option>
                    <option value="update">Update</option>
                    <option value="promotion">Promotion</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="text-[11px] font-semibold text-neutral-400 uppercase block mb-1">Channels</label>
                <div className="flex gap-2">
                  {['dashboard', 'email', 'whatsapp', 'push'].map(ch => (
                    <button key={ch} onClick={() => toggleChannel(ch)}
                      className={`flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${createChannels.includes(ch) ? 'bg-indigo-600 text-white border-indigo-600' : 'border-neutral-200 dark:border-neutral-800 hover:bg-neutral-50 dark:hover:bg-neutral-900'}`}>
                      {CHANNEL_ICONS[ch]} {ch}
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <input type="checkbox" checked={scheduled} onChange={e => setScheduled(e.target.checked)} className="rounded" />
                <span className="text-xs">Schedule for later</span>
                {scheduled && <input type="datetime-local" value={scheduleDate} onChange={e => setScheduleDate(e.target.value)} className="bg-transparent border border-neutral-200 dark:border-neutral-800 rounded-lg px-2 py-1 text-xs" />}
              </div>
            </div>
            <div className="flex justify-end gap-2 mt-6">
              <button onClick={() => setShowCreate(false)} className="rounded-lg border border-neutral-200 dark:border-neutral-800 px-4 py-2 text-xs font-semibold">Cancel</button>
              <button onClick={() => {
                if (createTitle && createMessage) {
                  handleAction('create', { title: createTitle, message: createMessage, type: createType, channels: createChannels });
                  setShowCreate(false);
                  setCreateTitle('');
                  setCreateMessage('');
                }
              }} className="rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 text-xs font-semibold flex items-center gap-1">
                <Send className="h-3.5 w-3.5" /> Create
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}</AnimatePresence>
    </div>
  );
}
