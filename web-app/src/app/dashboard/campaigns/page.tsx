'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { useSession } from 'next-auth/react';
import { motion, AnimatePresence } from 'framer-motion';
import StatusBadge from '@/components/ui/StatusBadge';
import MetricCard from '@/components/ui/MetricCard';
import {
  Send, Megaphone, Search, Filter, RefreshCw, Loader2,
  ChevronLeft, ChevronRight, Plus, X, Eye, Copy,
  Archive, Play, Pause, Calendar, Clock, BarChart3,
  Users, TrendingUp, DollarSign, Percent, Target,
  Mail, MessageSquare, Gift, Sparkles, Star, PartyPopper,
  LogOut, ShoppingCart, Layers, MousePointerClick,
  ArrowUpRight, EyeOff
} from 'lucide-react';

type CampaignType =
  | 'broadcast' | 'scheduled' | 'recurring' | 'welcome'
  | 'birthday' | 'anniversary' | 'festival' | 'checkout'
  | 'recovery' | 'abandoned_booking';

type CampaignStatus = 'draft' | 'scheduled' | 'active' | 'paused' | 'completed' | 'cancelled';

interface Campaign {
  id: string;
  name: string;
  type: CampaignType;
  status: CampaignStatus;
  message_text: string;
  template_id?: string;
  sent_count: number;
  read_count: number;
  read_rate: number;
  click_count: number;
  ctr: number;
  revenue: number;
  audience_size: number;
  created_at: string;
  scheduled_at?: string;
}

interface CampaignAnalytics {
  active_campaigns: number;
  total_sent: number;
  avg_read_rate: number;
  total_revenue: number;
  avg_ctr: number;
  roi: number;
  total_clicks: number;
}

type SortField = 'name' | 'type' | 'status' | 'sent_count' | 'read_rate' | 'ctr' | 'revenue' | 'created_at';
type TabView = 'all' | 'templates' | 'audience' | 'analytics';

const CAMPAIGN_TYPES: { key: CampaignType; label: string; icon: React.ReactNode; description: string }[] = [
  { key: 'broadcast', label: 'Broadcast', icon: <Send className="h-4 w-4" />, description: 'Send to all guests immediately' },
  { key: 'scheduled', label: 'Scheduled', icon: <Calendar className="h-4 w-4" />, description: 'Send at a specific date' },
  { key: 'recurring', label: 'Recurring', icon: <Clock className="h-4 w-4" />, description: 'Repeat on a schedule' },
  { key: 'welcome', label: 'Welcome', icon: <Sparkles className="h-4 w-4" />, description: 'Auto-sent on guest check-in' },
  { key: 'birthday', label: 'Birthday', icon: <Star className="h-4 w-4" />, description: 'Birthday wishes with offer' },
  { key: 'anniversary', label: 'Anniversary', icon: <PartyPopper className="h-4 w-4" />, description: 'Stay anniversary message' },
  { key: 'festival', label: 'Festival', icon: <Sparkles className="h-4 w-4" />, description: 'Festive season greetings' },
  { key: 'checkout', label: 'Checkout', icon: <LogOut className="h-4 w-4" />, description: 'Post-stay follow-up' },
  { key: 'recovery', label: 'Recovery', icon: <ShoppingCart className="h-4 w-4" />, description: 'Win back inactive guests' },
  { key: 'abandoned_booking', label: 'Abandoned Booking', icon: <Mail className="h-4 w-4" />, description: 'Remind about incomplete bookings' },
];

const STATUS_VARIANT: Record<CampaignStatus, 'warning' | 'info' | 'success' | 'warning' | 'neutral' | 'error'> = {
  draft: 'warning',
  scheduled: 'info',
  active: 'success',
  paused: 'warning',
  completed: 'neutral',
  cancelled: 'error',
};

const PAGE_SIZE = 15;

export default function CampaignsPage() {
  const { data: session } = useSession();
  const hotelId = (session?.user as any)?.hotel_id;

  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [analytics, setAnalytics] = useState<CampaignAnalytics | null>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<TabView>('all');
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<SortField>('created_at');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(1);

  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showPreviewModal, setShowPreviewModal] = useState<Campaign | null>(null);

  const [createName, setCreateName] = useState('');
  const [createType, setCreateType] = useState<CampaignType>('broadcast');
  const [createMessage, setCreateMessage] = useState('');
  const [createTemplateId, setCreateTemplateId] = useState('');
  const [createScheduledAt, setCreateScheduledAt] = useState('');
  const [createAudienceFilter, setCreateAudienceFilter] = useState('all');
  const [creating, setCreating] = useState(false);

  const fetchData = useCallback(async () => {
    if (!hotelId) return;
    try {
      setLoading(true);
      const [campRes, analRes] = await Promise.all([
        fetch(`/api/campaigns?hotel_id=${hotelId}`),
        fetch(`/api/campaigns/analytics?hotel_id=${hotelId}`),
      ]);
      const [campData, analData] = await Promise.all([campRes.json(), analRes.json()]);
      if (campData.success) setCampaigns(campData.campaigns || []);
      if (analData.success) setAnalytics(analData.analytics);
    } catch (err) {
      console.error('[Campaigns] Fetch failed:', err);
    } finally {
      setLoading(false);
    }
  }, [hotelId]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const formatDate = (d: string) =>
    new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });

  const formatCurrency = (n: number) =>
    new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(n);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hotelId) return;
    try {
      setCreating(true);
      const res = await fetch('/api/campaigns', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          hotel_id: hotelId,
          name: createName,
          type: createType,
          message_text: createMessage,
          template_id: createTemplateId || undefined,
          scheduled_at: createScheduledAt || undefined,
          audience_filter: createAudienceFilter,
        }),
      });
      const data = await res.json();
      if (data.success) {
        setShowCreateModal(false);
        setCreateName('');
        setCreateMessage('');
        setCreateTemplateId('');
        setCreateScheduledAt('');
        setCreateAudienceFilter('all');
        await fetchData();
      }
    } catch (err) {
      console.error('[Campaigns] Create failed:', err);
    } finally {
      setCreating(false);
    }
  };

  const handleAction = async (id: string, action: 'launch' | 'pause') => {
    try {
      const res = await fetch(`/api/campaigns/${id}/${action}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ hotel_id: hotelId }),
      });
      const data = await res.json();
      if (data.success) await fetchData();
    } catch (err) {
      console.error(`[Campaigns] ${action} failed:`, err);
    }
  };

  const handleDuplicate = async (campaign: Campaign) => {
    try {
      const res = await fetch('/api/campaigns', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          hotel_id: hotelId,
          name: `${campaign.name} (Copy)`,
          type: campaign.type,
          message_text: campaign.message_text,
          template_id: campaign.template_id,
          audience_filter: 'all',
        }),
      });
      const data = await res.json();
      if (data.success) await fetchData();
    } catch (err) {
      console.error('[Campaigns] Duplicate failed:', err);
    }
  };

  const handleArchive = async (id: string) => {
    try {
      const res = await fetch(`/api/campaigns/${id}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ hotel_id: hotelId }),
      });
      const data = await res.json();
      if (data.success) await fetchData();
    } catch (err) {
      console.error('[Campaigns] Archive failed:', err);
    }
  };

  const filtered = campaigns.filter(c => {
    if (!search) return true;
    const q = search.toLowerCase();
    return c.name.toLowerCase().includes(q) || c.type.toLowerCase().includes(q);
  });

  const sorted = [...filtered].sort((a, b) => {
    const dir = sortDir === 'asc' ? 1 : -1;
    if (sortBy === 'name') return a.name.localeCompare(b.name) * dir;
    if (sortBy === 'type') return a.type.localeCompare(b.type) * dir;
    if (sortBy === 'status') return a.status.localeCompare(b.status) * dir;
    if (sortBy === 'sent_count') return (a.sent_count - b.sent_count) * dir;
    if (sortBy === 'read_rate') return (a.read_rate - b.read_rate) * dir;
    if (sortBy === 'ctr') return (a.ctr - b.ctr) * dir;
    if (sortBy === 'revenue') return (a.revenue - b.revenue) * dir;
    return (new Date(a.created_at).getTime() - new Date(b.created_at).getTime()) * dir;
  });

  const paginated = sorted.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const totalPages = Math.ceil(sorted.length / PAGE_SIZE);

  const toggleSort = (key: SortField) => {
    if (sortBy === key) setSortDir(d => d === 'asc' ? 'desc' : 'asc');
    else { setSortBy(key); setSortDir('desc'); }
  };

  const sortIndicator = (key: SortField) => {
    if (sortBy !== key) return null;
    return <span className="ml-1 text-[9px]">{sortDir === 'asc' ? '▲' : '▼'}</span>;
  };

  if (loading) {
    return (
      <div className="flex h-96 items-center justify-center gap-2">
        <Loader2 className="h-5 w-5 animate-spin text-neutral-400" />
        <span className="text-xs text-neutral-500 font-medium">Loading campaigns...</span>
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between border-b border-neutral-200 dark:border-neutral-800 pb-5">
        <div>
          <h1 className="text-xl font-bold tracking-tight">Campaign Builder</h1>
          <p className="text-xs text-neutral-500 mt-0.5">Create, manage, and analyse marketing campaigns for your hotel.</p>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={fetchData}
            className="rounded-lg border border-neutral-200 dark:border-neutral-800 p-2 hover:bg-neutral-50 dark:hover:bg-neutral-900 transition-colors">
            <RefreshCw className="h-4 w-4" />
          </button>
          <button onClick={() => setShowCreateModal(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-neutral-900 text-white dark:bg-white dark:text-neutral-950 px-3.5 py-2 text-xs font-bold transition-colors hover:bg-neutral-800 dark:hover:bg-neutral-100">
            <Plus className="h-3.5 w-3.5" /> New Campaign
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <MetricCard
          title="Active Campaigns"
          value={analytics?.active_campaigns ?? 0}
          icon={Megaphone}
          iconClassName="text-emerald-600 dark:text-emerald-400"
          description="Currently running"
        />
        <MetricCard
          title="Total Sent"
          value={(analytics?.total_sent ?? 0).toLocaleString()}
          icon={Send}
          iconClassName="text-indigo-600 dark:text-indigo-400"
          description="Messages delivered"
        />
        <MetricCard
          title="Avg Read Rate"
          value={`${(analytics?.avg_read_rate ?? 0).toFixed(1)}%`}
          icon={Eye}
          iconClassName="text-blue-600 dark:text-blue-400"
          description="Opened / delivered"
          change={analytics?.avg_read_rate ? { value: `${(analytics.avg_read_rate - 40).toFixed(1)}%`, type: analytics.avg_read_rate > 40 ? 'positive' : 'negative' } : undefined}
        />
        <MetricCard
          title="Revenue Attributed"
          value={formatCurrency(analytics?.total_revenue ?? 0)}
          icon={DollarSign}
          iconClassName="text-amber-600 dark:text-amber-400"
          description="From campaign attribution"
          progressBar={analytics?.total_revenue ? { percentage: Math.min(100, (analytics.total_revenue / 500000) * 100), colorClass: 'bg-amber-500' } : undefined}
        />
      </div>

      {/* Tabs */}
      <div className="flex gap-0.5 border border-neutral-200 dark:border-neutral-800 rounded-xl p-1 bg-neutral-50/50 dark:bg-neutral-900/20 w-fit">
        {([{ key: 'all', label: 'All Campaigns' }, { key: 'templates', label: 'Templates' }, { key: 'audience', label: 'Audience' }, { key: 'analytics', label: 'Analytics' }] as { key: TabView; label: string }[]).map(t => (
          <button key={t.key} onClick={() => { setTab(t.key); setPage(1); }}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors ${tab === t.key
              ? 'bg-white dark:bg-neutral-950 text-neutral-900 dark:text-white shadow-xs border border-neutral-200 dark:border-neutral-800'
              : 'text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-300 border border-transparent'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'all' && (
        <>
          {/* Campaign Type Grid */}
          <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-4 shadow-xs">
            <h2 className="text-xs font-bold uppercase tracking-wider text-neutral-400 mb-3">Quick Create Campaign</h2>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2">
              {CAMPAIGN_TYPES.map(ct => (
                <button key={ct.key} onClick={() => { setCreateType(ct.key); setShowCreateModal(true); }}
                  className="flex flex-col items-center gap-1.5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50/50 dark:bg-neutral-900/20 p-3 hover:bg-indigo-50 dark:hover:bg-indigo-950/20 hover:border-indigo-300 dark:hover:border-indigo-800 transition-all group"
                >
                  <div className="rounded-lg bg-neutral-100 dark:bg-neutral-800 text-neutral-500 dark:text-neutral-400 p-2 group-hover:bg-indigo-100 dark:group-hover:bg-indigo-900/40 group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors">
                    {ct.icon}
                  </div>
                  <span className="text-[10px] font-bold text-neutral-600 dark:text-neutral-400 group-hover:text-indigo-700 dark:group-hover:text-indigo-300 transition-colors">{ct.label}</span>
                  <span className="text-[8px] text-neutral-400 text-center leading-tight hidden sm:block">{ct.description}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Filters */}
          <div className="flex flex-col gap-3 sm:flex-row bg-white dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl p-4">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-neutral-400" />
              <input
                type="text"
                placeholder="Search campaigns by name or type..."
                value={search}
                onChange={e => { setSearch(e.target.value); setPage(1); }}
                className="w-full bg-transparent pl-9 pr-4 py-2 text-sm border border-neutral-200 dark:border-neutral-800 rounded-lg focus:outline-none focus:ring-1 focus:ring-neutral-400"
              />
            </div>
            <div className="flex items-center gap-2">
              <Filter className="h-4 w-4 text-neutral-400 flex-shrink-0" />
              <select value={sortBy}
                onChange={e => setSortBy(e.target.value as SortField)}
                className="bg-transparent border border-neutral-200 dark:border-neutral-800 rounded-lg text-sm px-3 py-2 focus:outline-none"
              >
                <option value="created_at">Newest</option>
                <option value="name">Name</option>
                <option value="sent_count">Sent</option>
                <option value="read_rate">Read Rate</option>
                <option value="ctr">CTR</option>
                <option value="revenue">Revenue</option>
              </select>
            </div>
          </div>

          {/* Campaign Table */}
          {paginated.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-48 gap-3 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950">
              <Megaphone className="h-8 w-8 text-neutral-300" />
              <p className="text-sm text-neutral-500">
                {search ? 'No campaigns match your search' : 'No campaigns yet. Create your first broadcast!'}
              </p>
              <button onClick={() => setShowCreateModal(true)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-neutral-900 text-white dark:bg-white dark:text-neutral-950 px-3 py-1.5 text-xs font-bold hover:bg-neutral-800 dark:hover:bg-neutral-100 transition-colors">
                <Plus className="h-3.5 w-3.5" /> Create Campaign
              </button>
            </div>
          ) : (
            <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 shadow-xs overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-neutral-200 dark:border-neutral-800 bg-neutral-50/50 dark:bg-neutral-900/30 text-neutral-400">
                      <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px] cursor-pointer select-none" onClick={() => toggleSort('name')}>
                        Name {sortIndicator('name')}
                      </th>
                      <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px] cursor-pointer select-none" onClick={() => toggleSort('type')}>
                        Type {sortIndicator('type')}
                      </th>
                      <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px] cursor-pointer select-none" onClick={() => toggleSort('status')}>
                        Status {sortIndicator('status')}
                      </th>
                      <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px] cursor-pointer select-none text-right" onClick={() => toggleSort('sent_count')}>
                        Sent {sortIndicator('sent_count')}
                      </th>
                      <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px] cursor-pointer select-none text-right" onClick={() => toggleSort('read_rate')}>
                        Read Rate {sortIndicator('read_rate')}
                      </th>
                      <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px] cursor-pointer select-none text-right" onClick={() => toggleSort('ctr')}>
                        CTR {sortIndicator('ctr')}
                      </th>
                      <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px] cursor-pointer select-none text-right" onClick={() => toggleSort('revenue')}>
                        Revenue {sortIndicator('revenue')}
                      </th>
                      <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px] cursor-pointer select-none" onClick={() => toggleSort('created_at')}>
                        Created {sortIndicator('created_at')}
                      </th>
                      <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100 dark:divide-neutral-900">
                    {paginated.map((c) => (
                      <tr key={c.id} className="hover:bg-neutral-50/50 dark:hover:bg-neutral-900/20 transition-colors">
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2">
                            <div className="rounded-lg bg-indigo-50 dark:bg-indigo-950/30 p-1.5 text-indigo-600 dark:text-indigo-400">
                              {CAMPAIGN_TYPES.find(t => t.key === c.type)?.icon || <Send className="h-3.5 w-3.5" />}
                            </div>
                            <div>
                              <div className="font-semibold text-neutral-900 dark:text-white text-sm">{c.name}</div>
                              <div className="text-[10px] text-neutral-400 font-mono mt-0.5">ID: {c.id.slice(0, 8)}</div>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <span className="text-[11px] font-medium capitalize text-neutral-600 dark:text-neutral-400">{c.type.replace('_', ' ')}</span>
                        </td>
                        <td className="px-4 py-3">
                          <StatusBadge variant={STATUS_VARIANT[c.status]}>{c.status}</StatusBadge>
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-sm font-bold text-neutral-700 dark:text-neutral-300">
                          {c.sent_count.toLocaleString()}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <span className="font-mono text-sm font-bold text-neutral-700 dark:text-neutral-300">{c.read_rate.toFixed(1)}%</span>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <span className="font-mono text-sm font-bold text-neutral-700 dark:text-neutral-300">{c.ctr.toFixed(1)}%</span>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <span className="font-mono text-sm font-bold text-emerald-600 dark:text-emerald-400">{formatCurrency(c.revenue)}</span>
                        </td>
                        <td className="px-4 py-3 text-neutral-500 font-mono text-[11px]">{formatDate(c.created_at)}</td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-1">
                            {c.status === 'draft' && (
                              <button onClick={() => handleAction(c.id, 'launch')}
                                className="rounded-lg border border-neutral-200 dark:border-neutral-800 p-1.5 hover:bg-emerald-50 dark:hover:bg-emerald-950/20 hover:border-emerald-300 dark:hover:border-emerald-700 transition-colors group"
                                title="Launch">
                                <Play className="h-3.5 w-3.5 text-neutral-400 group-hover:text-emerald-600 dark:group-hover:text-emerald-400" />
                              </button>
                            )}
                            {c.status === 'active' && (
                              <button onClick={() => handleAction(c.id, 'pause')}
                                className="rounded-lg border border-neutral-200 dark:border-neutral-800 p-1.5 hover:bg-amber-50 dark:hover:bg-amber-950/20 hover:border-amber-300 dark:hover:border-amber-700 transition-colors group"
                                title="Pause">
                                <Pause className="h-3.5 w-3.5 text-neutral-400 group-hover:text-amber-600 dark:group-hover:text-amber-400" />
                              </button>
                            )}
                            <button onClick={() => setShowPreviewModal(c)}
                              className="rounded-lg border border-neutral-200 dark:border-neutral-800 p-1.5 hover:bg-neutral-50 dark:hover:bg-neutral-900 transition-colors group"
                              title="Preview">
                              <Eye className="h-3.5 w-3.5 text-neutral-400 group-hover:text-neutral-700 dark:group-hover:text-neutral-300" />
                            </button>
                            <button onClick={() => handleDuplicate(c)}
                              className="rounded-lg border border-neutral-200 dark:border-neutral-800 p-1.5 hover:bg-neutral-50 dark:hover:bg-neutral-900 transition-colors group"
                              title="Duplicate">
                              <Copy className="h-3.5 w-3.5 text-neutral-400 group-hover:text-neutral-700 dark:group-hover:text-neutral-300" />
                            </button>
                            <button onClick={() => handleArchive(c.id)}
                              className="rounded-lg border border-neutral-200 dark:border-neutral-800 p-1.5 hover:bg-rose-50 dark:hover:bg-rose-950/20 hover:border-rose-300 dark:hover:border-rose-700 transition-colors group"
                              title="Archive">
                              <Archive className="h-3.5 w-3.5 text-neutral-400 group-hover:text-rose-600 dark:group-hover:text-rose-400" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {totalPages > 1 && (
                <div className="flex items-center justify-between border-t border-neutral-200 dark:border-neutral-800 px-4 py-3">
                  <span className="text-[11px] text-neutral-400 font-mono">
                    {((page - 1) * PAGE_SIZE) + 1}–{Math.min(page * PAGE_SIZE, sorted.length)} of {sorted.length} campaigns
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
          )}
        </>
      )}

      {tab === 'templates' && (
        <div className="flex flex-col items-center justify-center h-48 gap-3 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950">
          <Layers className="h-8 w-8 text-neutral-300" />
          <p className="text-sm text-neutral-500">Message templates are managed in the Templates section.</p>
        </div>
      )}

      {tab === 'audience' && (
        <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-5 shadow-xs">
          <h2 className="text-xs font-bold uppercase tracking-wider text-neutral-400 mb-4">Audience Segment Preview</h2>
          <div className="grid gap-4 sm:grid-cols-3">
            {[{ label: 'All Guests', value: '1,284', color: 'text-indigo-600', desc: 'All registered guests' },
              { label: 'Recent Activity', value: '847', color: 'text-emerald-600', desc: 'Active in last 30 days' },
              { label: 'High Value', value: '214', color: 'text-amber-600', desc: '3+ stays or >₹10k spend' },
            ].map(s => (
              <div key={s.label} className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50/50 dark:bg-neutral-900/20 p-4">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-neutral-400">{s.label}</span>
                  <Users className="h-4 w-4 text-neutral-400" />
                </div>
                <div className={`text-2xl font-bold ${s.color}`}>{s.value}</div>
                <p className="text-[10px] text-neutral-400 mt-1">{s.desc}</p>
                <div className="mt-3">
                  <div className="h-1.5 w-full rounded-full bg-neutral-100 dark:bg-neutral-900 overflow-hidden">
                    <div className="h-full rounded-full bg-neutral-900 dark:bg-white transition-all" style={{ width: `${(parseInt(s.value.replace(',', '')) / 1284) * 100}%` }} />
                  </div>
                </div>
              </div>
            ))}
          </div>
          <p className="text-[10px] text-neutral-400 font-mono mt-4">
            Estimated reach based on current guest database. Actual reach depends on campaign type and guest opt-in status.
          </p>
        </div>
      )}

      {tab === 'analytics' && (
        <div className="grid gap-6 md:grid-cols-2">
          <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-5 shadow-xs space-y-4">
            <div className="flex items-center gap-1.5 border-b border-neutral-100 dark:border-neutral-900 pb-3">
              <BarChart3 className="h-4 w-4 text-neutral-400" />
              <h2 className="text-xs font-bold uppercase tracking-wider text-neutral-400">Campaign Performance Stats</h2>
            </div>
            <div className="space-y-3 text-xs">
              <div className="flex justify-between border-b border-neutral-100 dark:border-neutral-900 pb-2">
                <span className="text-neutral-500">Average Read Rate</span>
                <span className="font-bold text-neutral-800 dark:text-neutral-200">{(analytics?.avg_read_rate ?? 0).toFixed(1)}%</span>
              </div>
              <div className="flex justify-between border-b border-neutral-100 dark:border-neutral-900 pb-2">
                <span className="text-neutral-500">Average CTR</span>
                <span className="font-bold text-neutral-800 dark:text-neutral-200">{(analytics?.avg_ctr ?? 0).toFixed(1)}%</span>
              </div>
              <div className="flex justify-between border-b border-neutral-100 dark:border-neutral-900 pb-2">
                <span className="text-neutral-500">Total Campaigns Run</span>
                <span className="font-bold text-neutral-800 dark:text-neutral-200">{campaigns.length}</span>
              </div>
              <div className="flex justify-between border-b border-neutral-100 dark:border-neutral-900 pb-2">
                <span className="text-neutral-500">Total Messages Sent</span>
                <span className="font-bold text-neutral-800 dark:text-neutral-200">{(analytics?.total_sent ?? 0).toLocaleString()}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-neutral-500">Total Clicks</span>
                <span className="font-bold text-neutral-800 dark:text-neutral-200">{(analytics?.total_clicks ?? 0).toLocaleString()}</span>
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-5 shadow-xs space-y-4">
            <div className="flex items-center gap-1.5 border-b border-neutral-100 dark:border-neutral-900 pb-3">
              <TrendingUp className="h-4 w-4 text-neutral-400" />
              <h2 className="text-xs font-bold uppercase tracking-wider text-neutral-400">Revenue & ROI Breakdown</h2>
            </div>
            <div className="space-y-3 text-xs">
              <div className="flex justify-between border-b border-neutral-100 dark:border-neutral-900 pb-2">
                <span className="text-neutral-500">Total Revenue Attributed</span>
                <span className="font-bold text-emerald-600">{formatCurrency(analytics?.total_revenue ?? 0)}</span>
              </div>
              <div className="flex justify-between border-b border-neutral-100 dark:border-neutral-900 pb-2">
                <span className="text-neutral-500">Return on Investment</span>
                <span className={`font-bold ${(analytics?.roi ?? 0) >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                  {(analytics?.roi ?? 0).toFixed(1)}x
                </span>
              </div>
              <div className="flex justify-between border-b border-neutral-100 dark:border-neutral-900 pb-2">
                <span className="text-neutral-500">Average Revenue/Campaign</span>
                <span className="font-bold text-neutral-800 dark:text-neutral-200">
                  {formatCurrency((analytics?.total_revenue ?? 0) / Math.max(campaigns.length, 1))}
                </span>
              </div>
              <div className="flex justify-between border-b border-neutral-100 dark:border-neutral-900 pb-2">
                <span className="text-neutral-500">Revenue per 1k Sent</span>
                <span className="font-bold text-neutral-800 dark:text-neutral-200">
                  {formatCurrency(analytics?.total_sent ? (analytics.total_revenue / analytics.total_sent) * 1000 : 0)}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Create Campaign Modal */}
      <AnimatePresence>
        {showCreateModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setShowCreateModal(false)}
              className="absolute inset-0 bg-black/40 backdrop-blur-xs"
            />
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="relative w-full max-w-lg bg-white dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl p-6 shadow-xl space-y-6 max-h-[90vh] overflow-y-auto"
            >
              <div className="flex items-start justify-between border-b border-neutral-100 dark:border-neutral-900 pb-3">
                <div>
                  <h2 className="text-base font-bold">Create New Campaign</h2>
                  <p className="text-xs text-neutral-400 mt-0.5">Define your campaign details below.</p>
                </div>
                <button onClick={() => setShowCreateModal(false)}
                  className="rounded-lg p-1 text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-900">
                  <X className="h-4 w-4" />
                </button>
              </div>

              <form onSubmit={handleCreate} className="space-y-4">
                <div>
                  <label className="text-[10px] font-semibold uppercase text-neutral-400 block mb-1">Campaign Name</label>
                  <input type="text" required value={createName} onChange={e => setCreateName(e.target.value)}
                    placeholder="e.g. Summer Welcome Offer"
                    className="w-full bg-transparent text-sm border border-neutral-200 dark:border-neutral-800 rounded-lg px-3 py-2 focus:outline-none focus:ring-1 focus:ring-neutral-400"
                  />
                </div>

                <div>
                  <label className="text-[10px] font-semibold uppercase text-neutral-400 block mb-1">Campaign Type</label>
                  <div className="grid grid-cols-2 gap-2">
                    {CAMPAIGN_TYPES.map(ct => (
                      <button key={ct.key} type="button" onClick={() => setCreateType(ct.key)}
                        className={`flex items-center gap-2 rounded-lg border p-2 text-xs transition-all ${createType === ct.key
                          ? 'border-indigo-400 dark:border-indigo-500 bg-indigo-50 dark:bg-indigo-950/30 text-indigo-700 dark:text-indigo-300 shadow-sm'
                          : 'border-neutral-200 dark:border-neutral-800 text-neutral-500 hover:bg-neutral-50 dark:hover:bg-neutral-900'
                        }`}
                      >
                        <div className={`p-1 rounded ${createType === ct.key ? 'text-indigo-600 dark:text-indigo-400' : 'text-neutral-400'}`}>
                          {ct.icon}
                        </div>
                        <span className="font-medium">{ct.label}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="text-[10px] font-semibold uppercase text-neutral-400 block mb-1">Message Text</label>
                  <textarea required value={createMessage} onChange={e => setCreateMessage(e.target.value)}
                    placeholder="Write your campaign message here..."
                    rows={3}
                    className="w-full bg-transparent text-sm border border-neutral-200 dark:border-neutral-800 rounded-lg px-3 py-2 focus:outline-none focus:ring-1 focus:ring-neutral-400 resize-none"
                  />
                </div>

                <div>
                  <label className="text-[10px] font-semibold uppercase text-neutral-400 block mb-1">Template (optional)</label>
                  <select value={createTemplateId} onChange={e => setCreateTemplateId(e.target.value)}
                    className="w-full bg-transparent text-sm border border-neutral-200 dark:border-neutral-800 rounded-lg px-3 py-2 focus:outline-none"
                  >
                    <option value="">No template — plain text</option>
                    <option value="welcome">Welcome Template</option>
                    <option value="offer">Special Offer Template</option>
                    <option value="reminder">Reminder Template</option>
                  </select>
                </div>

                {(createType === 'scheduled' || createType === 'recurring') && (
                  <div>
                    <label className="text-[10px] font-semibold uppercase text-neutral-400 block mb-1">Schedule Date</label>
                    <input type="datetime-local" value={createScheduledAt} onChange={e => setCreateScheduledAt(e.target.value)}
                      className="w-full bg-transparent text-sm border border-neutral-200 dark:border-neutral-800 rounded-lg px-3 py-2 focus:outline-none focus:ring-1 focus:ring-neutral-400"
                    />
                  </div>
                )}

                <div>
                  <label className="text-[10px] font-semibold uppercase text-neutral-400 block mb-1">Audience Filter</label>
                  <select value={createAudienceFilter} onChange={e => setCreateAudienceFilter(e.target.value)}
                    className="w-full bg-transparent text-sm border border-neutral-200 dark:border-neutral-800 rounded-lg px-3 py-2 focus:outline-none"
                  >
                    <option value="all">All Guests</option>
                    <option value="recent">Recent Activity (last 30 days)</option>
                    <option value="high_value">High Value (3+ stays)</option>
                    <option value="new">New Guests (first stay)</option>
                    <option value="inactive">Inactive (90+ days)</option>
                  </select>
                </div>

                <div className="flex justify-end gap-2 border-t border-neutral-100 dark:border-neutral-900 pt-4">
                  <button type="button" onClick={() => setShowCreateModal(false)}
                    className="rounded-lg border border-neutral-200 hover:bg-neutral-50 dark:border-neutral-800 dark:hover:bg-neutral-900 px-4 py-2 text-xs font-semibold">
                    Cancel
                  </button>
                  <button type="submit" disabled={creating}
                    className="rounded-lg bg-neutral-900 hover:bg-neutral-800 text-white dark:bg-white dark:hover:bg-neutral-100 dark:text-neutral-950 px-4 py-2 text-xs font-bold transition-colors disabled:opacity-50 inline-flex items-center gap-1.5">
                    {creating && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    {creating ? 'Creating...' : 'Create Campaign'}
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Preview Modal */}
      <AnimatePresence>
        {showPreviewModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setShowPreviewModal(null)}
              className="absolute inset-0 bg-black/40 backdrop-blur-xs"
            />
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="relative w-full max-w-md bg-white dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl p-6 shadow-xl space-y-4"
            >
              <div className="flex items-start justify-between border-b border-neutral-100 dark:border-neutral-900 pb-3">
                <div>
                  <h2 className="text-base font-bold">{showPreviewModal.name}</h2>
                  <p className="text-xs text-neutral-400 mt-0.5 capitalize">{showPreviewModal.type.replace('_', ' ')} campaign</p>
                </div>
                <button onClick={() => setShowPreviewModal(null)}
                  className="rounded-lg p-1 text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-900">
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="rounded-xl bg-neutral-50 dark:bg-neutral-900/30 border border-neutral-200 dark:border-neutral-800 p-4">
                {showPreviewModal.template_id ? (
                  <div className="space-y-3">
                    <div className="flex items-center gap-2 border-b border-neutral-200 dark:border-neutral-800 pb-2">
                      <Mail className="h-4 w-4 text-indigo-500" />
                      <span className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 uppercase">Template: {showPreviewModal.template_id}</span>
                    </div>
                    <div className="text-sm text-neutral-700 dark:text-neutral-300 leading-relaxed">
                      {showPreviewModal.message_text}
                    </div>
                  </div>
                ) : (
                  <div className="flex items-start gap-3">
                    <div className="rounded-full bg-indigo-100 dark:bg-indigo-950/40 p-2 flex-shrink-0 mt-0.5">
                      <MessageSquare className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2 mb-1">
                        <span className="text-xs font-bold text-neutral-900 dark:text-white">Radha AI</span>
                        <span className="text-[9px] text-neutral-400">via WhatsApp</span>
                      </div>
                      <p className="text-sm text-neutral-600 dark:text-neutral-400 leading-relaxed">
                        {showPreviewModal.message_text}
                      </p>
                    </div>
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between text-[10px] text-neutral-400 font-mono">
                <div className="flex items-center gap-1">
                  <Users className="h-3 w-3" />
                  Audience: {showPreviewModal.audience_size.toLocaleString()}
                </div>
                <span>Status: <StatusBadge variant={STATUS_VARIANT[showPreviewModal.status]}>{showPreviewModal.status}</StatusBadge></span>
              </div>

              <div className="flex justify-end gap-2 border-t border-neutral-100 dark:border-neutral-900 pt-3">
                <button onClick={() => setShowPreviewModal(null)}
                  className="rounded-lg border border-neutral-200 hover:bg-neutral-50 dark:border-neutral-800 dark:hover:bg-neutral-900 px-4 py-2 text-xs font-semibold">
                  Close
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}