'use client';

import React, { useState, useEffect } from 'react';
import { useSession } from 'next-auth/react';
import { Bell, Plus, Loader2, Search, RefreshCw, Mail, MessageSquare, Smartphone, Globe, Bell as BellIcon } from 'lucide-react';
import StatusBadge from '@/components/ui/StatusBadge';

interface NotificationRule {
  id: string;
  name: string;
  description: string;
  event_type: string;
  channels: string[];
  priority: number;
  status: string;
  created_at: string;
}

interface NotificationTemplate {
  id: string;
  name: string;
  channel: string;
  subject: string;
  status: string;
}

export default function NotificationsPage() {
  const { data: session } = useSession();
  const [rules, setRules] = useState<NotificationRule[]>([]);
  const [templates, setTemplates] = useState<NotificationTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<'rules' | 'templates' | 'delivery'>('rules');
  const [deliveryLog, setDeliveryLog] = useState<any[]>([]);
  const [search, setSearch] = useState('');

  const hotelId = (session?.user as any)?.hotel_id;

  const fetchData = async () => {
    if (!hotelId) return;
    try {
      const [rulesRes, tmplRes, delRes] = await Promise.all([
        fetch(`/api/automation/notifications/rules?hotel_id=${hotelId}`),
        fetch(`/api/automation/notifications/templates?hotel_id=${hotelId}`),
        fetch(`/api/automation/notifications/delivery?hotel_id=${hotelId}`),
      ]);
      const [rulesData, tmplData, delData] = await Promise.all([rulesRes.json(), tmplRes.json(), delRes.json()]);
      if (rulesData.success) setRules(rulesData.rules);
      if (tmplData.success) setTemplates(tmplData.templates);
      if (delData.success) setDeliveryLog(delData.logs);
    } catch (err) { console.error(err);
    } finally { setLoading(false); }
  };

  useEffect(() => { fetchData(); }, [hotelId]);

  const channelIcon = (ch: string) => {
    switch (ch) {
      case 'email': return <Mail className="h-3 w-3" />;
      case 'whatsapp': return <MessageSquare className="h-3 w-3" />;
      case 'sms': return <Smartphone className="h-3 w-3" />;
      case 'push': return <BellIcon className="h-3 w-3" />;
      case 'webhook': return <Globe className="h-3 w-3" />;
      default: return <BellIcon className="h-3 w-3" />;
    }
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight">Notifications</h1>
          <p className="text-xs text-neutral-500 mt-1">Rule-based notification automation with multi-channel delivery</p>
        </div>
        <button onClick={fetchData} className="rounded-xl p-2.5 border border-neutral-200 dark:border-neutral-800 hover:bg-neutral-50 dark:hover:bg-neutral-900"><RefreshCw className="h-4 w-4" /></button>
      </div>

      <div className="flex gap-4 border-b border-neutral-200 dark:border-neutral-800">
        {['rules', 'templates', 'delivery'].map(t => (
          <button key={t} onClick={() => setTab(t as any)} className={`pb-3 px-1 text-xs font-bold tracking-wider border-b-2 transition-colors ${tab === t ? 'border-neutral-900 dark:border-white text-neutral-900 dark:text-white' : 'border-transparent text-neutral-400 hover:text-neutral-600'}`}>
            {t === 'rules' ? 'Rules' : t === 'templates' ? 'Templates' : 'Delivery Log'}
          </button>
        ))}
      </div>

      {loading ? <div className="flex h-64 items-center justify-center"><Loader2 className="h-6 w-6 animate-spin text-neutral-400" /></div> : (
        <>
          {tab === 'rules' && (
            <div className="grid gap-3">
              {rules.map(rule => (
                <div key={rule.id} className="p-4 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 shadow-sm">
                  <div className="flex items-center justify-between">
                    <div className="space-y-1">
                      <div className="flex items-center gap-3">
                        <h3 className="font-bold text-sm">{rule.name}</h3>
                        <StatusBadge variant={rule.status === 'active' ? 'success' : 'warning'}>{rule.status}</StatusBadge>
                      </div>
                      <p className="text-[10px] text-neutral-400">Event: {rule.event_type}</p>
                      <div className="flex items-center gap-2 mt-1">
                        {rule.channels.map(ch => (
                          <span key={ch} className="flex items-center gap-1 text-[10px] text-neutral-500 bg-neutral-100 dark:bg-neutral-900 px-2 py-0.5 rounded">
                            {channelIcon(ch)} {ch}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              ))}
              {rules.length === 0 && <p className="text-sm text-neutral-400 text-center py-12">No notification rules</p>}
            </div>
          )}

          {tab === 'templates' && (
            <div className="grid gap-3">
              {templates.map(tmpl => (
                <div key={tmpl.id} className="p-4 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 shadow-sm">
                  <div className="flex items-center gap-3 justify-between">
                    <div className="flex items-center gap-3">
                      {channelIcon(tmpl.channel)}
                      <div>
                        <h3 className="font-bold text-sm">{tmpl.name}</h3>
                        <p className="text-[10px] text-neutral-400 font-mono">{tmpl.channel} {tmpl.subject && `- ${tmpl.subject}`}</p>
                      </div>
                    </div>
                    <StatusBadge variant={tmpl.status === 'active' ? 'success' : 'neutral'}>{tmpl.status}</StatusBadge>
                  </div>
                </div>
              ))}
              {templates.length === 0 && <p className="text-sm text-neutral-400 text-center py-12">No templates</p>}
            </div>
          )}

          {tab === 'delivery' && (
            <div className="grid gap-3">
              {deliveryLog.slice(0, 100).map(log => (
                <div key={log.id} className="p-3 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 shadow-sm">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      {channelIcon(log.channel)}
                      <div>
                        <span className="text-xs font-semibold">{log.recipient}</span>
                        <p className="text-[10px] text-neutral-400">{log.subject || log.channel}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <StatusBadge variant={log.status === 'sent' || log.status === 'delivered' ? 'success' : log.status === 'failed' || log.status === 'bounced' ? 'error' : 'warning'}>{log.status}</StatusBadge>
                      <span className="text-[9px] text-neutral-400 font-mono">{new Date(log.created_at).toLocaleString()}</span>
                    </div>
                  </div>
                </div>
              ))}
              {deliveryLog.length === 0 && <p className="text-sm text-neutral-400 text-center py-12">No delivery records</p>}
            </div>
          )}
        </>
      )}
    </div>
  );
}
