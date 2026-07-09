'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { useSession } from 'next-auth/react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Activity, CheckCircle2, PauseCircle, AlertCircle,
  Send, Clock, XCircle, RefreshCw, SkipForward,
  Play, Edit3, Trash2, Loader2, ChevronRight,
  MessageSquare, Phone, Mail, Calendar,
  ArrowRight, AlertTriangle, RotateCcw
} from 'lucide-react';

interface JourneyStats {
  active_journeys: number;
  completed_today: number;
  paused: number;
  failed_automations: number;
}

interface StageCount {
  stage: string;
  count: number;
}

interface ScheduledMessage {
  id: string;
  guest_name: string;
  guest_phone: string;
  stage: string;
  message_preview: string;
  scheduled_at: string;
  status: 'scheduled' | 'sent' | 'failed' | 'skipped';
}

interface ActiveJourney {
  id: string;
  guest_name: string;
  guest_phone: string;
  current_stage: string;
  started_at: string;
  status: 'active' | 'paused' | 'completed';
  last_action?: string;
}

interface AutomationItem {
  id: string;
  guest_name: string;
  automation_type: string;
  stage: string;
  trigger_at: string;
  status: string;
}

interface FailedAutomation {
  id: string;
  guest_name: string;
  stage: string;
  error_message: string;
  failed_at: string;
  retry_count: number;
}

interface DeliveredMessage {
  id: string;
  guest_name: string;
  stage: string;
  message: string;
  delivered_at: string;
  status: 'sent' | 'delivered' | 'read';
}

interface ReadReceipt {
  id: string;
  guest_name: string;
  message_preview: string;
  read_at: string;
  stage: string;
}

interface RetryItem {
  id: string;
  guest_name: string;
  item_type: string;
  error: string;
  retry_count: number;
  max_retries: number;
  last_attempt: string;
}

interface DeadLetter {
  id: string;
  guest_name: string;
  item_type: string;
  error: string;
  final_attempt: string;
  payload: string;
}

interface JourneyAnalytics {
  total_messages_sent: number;
  total_delivered: number;
  total_read: number;
  total_failed: number;
  avg_completion_time_hours: number;
  conversion_rate: number;
}

const JOURNEY_STAGES = [
  'Booking Confirmed',
  'Pre-arrival',
  'Check-in',
  'Room Ready',
  'Guest Requests',
  'Checkout',
  'Feedback',
  'Review Request'
];

const STAGE_ICONS: Record<string, string> = {
  'Booking Confirmed': '📋',
  'Pre-arrival': '✈️',
  'Check-in': '🔑',
  'Room Ready': '🛏️',
  'Guest Requests': '💬',
  'Checkout': '🧾',
  'Feedback': '⭐',
  'Review Request': '📝',
};

export default function JourneyDashboard() {
  const { data: session } = useSession();
  const hotelId = (session?.user as any)?.hotel_id;

  const [stats, setStats] = useState<JourneyStats | null>(null);
  const [scheduledMessages, setScheduledMessages] = useState<ScheduledMessage[]>([]);
  const [activeJourneys, setActiveJourneys] = useState<ActiveJourney[]>([]);
  const [retryQueue, setRetryQueue] = useState<RetryItem[]>([]);
  const [deadLetters, setDeadLetters] = useState<DeadLetter[]>([]);
  const [analytics, setAnalytics] = useState<JourneyAnalytics | null>(null);
  const [stageCounts, setStageCounts] = useState<StageCount[]>([]);
  const [pendingAutomations, setPendingAutomations] = useState<AutomationItem[]>([]);
  const [failedAutomations, setFailedAutomations] = useState<FailedAutomation[]>([]);
  const [deliveredMessages, setDeliveredMessages] = useState<DeliveredMessage[]>([]);
  const [readReceipts, setReadReceipts] = useState<ReadReceipt[]>([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionLoading, setActionLoading] = useState<string | null>(null);

  const fetchAll = useCallback(async () => {
    if (!hotelId) return;
    setLoading(true);
    setError(null);
    try {
      const [statsRes, scheduledRes, activeRes, retryRes, deadRes, analyticsRes] = await Promise.all([
        fetch(`/api/journey/stats?hotel_id=${hotelId}`),
        fetch(`/api/journey/scheduled?hotel_id=${hotelId}`),
        fetch(`/api/journey/active?hotel_id=${hotelId}`),
        fetch(`/api/queue/retry-queue?hotel_id=${hotelId}`),
        fetch(`/api/queue/dead-letters?hotel_id=${hotelId}`),
        fetch(`/api/journey/analytics?hotel_id=${hotelId}`),
      ]);

      const [statsData, scheduledData, activeData, retryData, deadData, analyticsData] = await Promise.all([
        statsRes.json(),
        scheduledRes.json(),
        activeRes.json(),
        retryRes.json(),
        deadRes.json(),
        analyticsRes.json(),
      ]);

      if (statsData.success) setStats(statsData.stats ?? statsData);
      if (scheduledData.success) setScheduledMessages(scheduledData.messages ?? scheduledData.scheduled ?? []);
      if (activeData.success) {
        setActiveJourneys(activeData.journeys ?? []);
        setStageCounts(activeData.stage_counts ?? []);
        setPendingAutomations(activeData.pending_automations ?? []);
        setFailedAutomations(activeData.failed_automations ?? []);
        setDeliveredMessages(activeData.delivered_messages ?? []);
        setReadReceipts(activeData.read_receipts ?? []);
      }
      if (retryData.success) setRetryQueue(retryData.items ?? []);
      if (deadData.success) setDeadLetters(deadData.items ?? []);
      if (analyticsData.success) setAnalytics(analyticsData.analytics ?? analyticsData);
    } catch (err) {
      console.error('[Journey] Fetch failed:', err);
      setError('Failed to load journey data. Please try again.');
    } finally {
      setLoading(false);
    }
  }, [hotelId]);

  useEffect(() => {
    fetchAll();
  }, [fetchAll]);

  const performAction = async (action: string, payload: Record<string, any>) => {
    const key = `${action}-${payload.guest_id || payload.message_id || payload.id}`;
    setActionLoading(key);
    try {
      const res = await fetch('/api/journey/action', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, ...payload, hotel_id: hotelId }),
      });
      const data = await res.json();
      if (data.success) {
        await fetchAll();
      }
    } catch (err) {
      console.error(`[Journey] Action ${action} failed:`, err);
    } finally {
      setActionLoading(null);
    }
  };

  const formatDate = (dateStr: string) => {
    return new Date(dateStr).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
  };

  const formatTime = (dateStr: string) => {
    return new Date(dateStr).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
  };

  const formatDateTime = (dateStr: string) => {
    const d = new Date(dateStr);
    return `${d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })} ${d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}`;
  };

  const getStageIndex = (stage: string) => {
    return JOURNEY_STAGES.indexOf(stage);
  };

  const getStatusVariant = (status: string) => {
    switch (status) {
      case 'completed': case 'sent': case 'delivered': case 'read': case 'success':
        return 'success';
      case 'pending': case 'scheduled': case 'active':
        return 'info';
      case 'paused': case 'skipped':
        return 'warning';
      case 'failed': case 'error':
        return 'error';
      default:
        return 'neutral';
    }
  };

  if (loading) {
    return (
      <div className="flex h-96 items-center justify-center gap-2">
        <Loader2 className="h-5 w-5 animate-spin text-neutral-400" />
        <span className="text-xs text-neutral-500 font-medium">Loading journey data...</span>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex flex-col items-center justify-center h-96 gap-3">
        <AlertCircle className="h-8 w-8 text-rose-400" />
        <p className="text-sm text-neutral-500">{error}</p>
        <button
          onClick={fetchAll}
          className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 dark:border-neutral-800 px-3.5 py-2 text-xs font-semibold hover:bg-neutral-50 dark:hover:bg-neutral-900"
        >
          <RefreshCw className="h-3.5 w-3.5" /> Retry
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between border-b border-neutral-200 dark:border-neutral-800 pb-5">
        <div>
          <h1 className="text-xl font-bold tracking-tight">Guest Journey Dashboard</h1>
          <p className="text-xs text-neutral-500 mt-0.5">
            Manage the entire guest journey lifecycle — from booking confirmation to review requests.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={fetchAll}
            className="rounded-lg border border-neutral-200 dark:border-neutral-800 p-2 hover:bg-neutral-50 dark:hover:bg-neutral-900 transition-colors"
          >
            <RefreshCw className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Journey Overview KPIs */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.05 }}
          className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-4 shadow-xs"
        >
          <div className="flex items-center justify-between text-neutral-400 mb-2">
            <span className="text-[10px] font-semibold uppercase tracking-wider">Active Journeys</span>
            <Activity className="h-4 w-4 text-indigo-500" />
          </div>
          <div className="text-2xl font-bold text-indigo-600 dark:text-indigo-400">{stats?.active_journeys ?? 0}</div>
          <p className="text-[10px] text-neutral-400 font-mono mt-1">Currently in progress</p>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.1 }}
          className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-4 shadow-xs"
        >
          <div className="flex items-center justify-between text-neutral-400 mb-2">
            <span className="text-[10px] font-semibold uppercase tracking-wider">Completed Today</span>
            <CheckCircle2 className="h-4 w-4 text-emerald-500" />
          </div>
          <div className="text-2xl font-bold text-emerald-600 dark:text-emerald-400">{stats?.completed_today ?? 0}</div>
          <p className="text-[10px] text-neutral-400 font-mono mt-1">Journeys finished</p>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.15 }}
          className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-4 shadow-xs"
        >
          <div className="flex items-center justify-between text-neutral-400 mb-2">
            <span className="text-[10px] font-semibold uppercase tracking-wider">Paused</span>
            <PauseCircle className="h-4 w-4 text-amber-500" />
          </div>
          <div className="text-2xl font-bold text-amber-600 dark:text-amber-400">{stats?.paused ?? 0}</div>
          <p className="text-[10px] text-neutral-400 font-mono mt-1">Awaiting resume</p>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.2 }}
          className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-4 shadow-xs"
        >
          <div className="flex items-center justify-between text-neutral-400 mb-2">
            <span className="text-[10px] font-semibold uppercase tracking-wider">Failed Automations</span>
            <AlertCircle className="h-4 w-4 text-rose-500" />
          </div>
          <div className="text-2xl font-bold text-rose-600 dark:text-rose-400">{stats?.failed_automations ?? 0}</div>
          <p className="text-[10px] text-neutral-400 font-mono mt-1">Need attention</p>
        </motion.div>
      </div>

      {/* Journey Analytics Summary */}
      {analytics && (
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.25 }}
          className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6"
        >
          <div className="rounded-lg border border-neutral-100 dark:border-neutral-800 bg-neutral-50/50 dark:bg-neutral-900/20 p-3 text-center">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-neutral-400">Sent</div>
            <div className="text-lg font-bold text-neutral-800 dark:text-neutral-200">{analytics.total_messages_sent}</div>
          </div>
          <div className="rounded-lg border border-neutral-100 dark:border-neutral-800 bg-neutral-50/50 dark:bg-neutral-900/20 p-3 text-center">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-neutral-400">Delivered</div>
            <div className="text-lg font-bold text-emerald-600">{analytics.total_delivered}</div>
          </div>
          <div className="rounded-lg border border-neutral-100 dark:border-neutral-800 bg-neutral-50/50 dark:bg-neutral-900/20 p-3 text-center">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-neutral-400">Read</div>
            <div className="text-lg font-bold text-blue-600">{analytics.total_read}</div>
          </div>
          <div className="rounded-lg border border-neutral-100 dark:border-neutral-800 bg-neutral-50/50 dark:bg-neutral-900/20 p-3 text-center">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-neutral-400">Failed</div>
            <div className="text-lg font-bold text-rose-600">{analytics.total_failed}</div>
          </div>
          <div className="rounded-lg border border-neutral-100 dark:border-neutral-800 bg-neutral-50/50 dark:bg-neutral-900/20 p-3 text-center">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-neutral-400">Avg Time</div>
            <div className="text-lg font-bold text-neutral-800 dark:text-neutral-200">{analytics.avg_completion_time_hours}h</div>
          </div>
          <div className="rounded-lg border border-neutral-100 dark:border-neutral-800 bg-neutral-50/50 dark:bg-neutral-900/20 p-3 text-center">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-neutral-400">Conversion</div>
            <div className="text-lg font-bold text-indigo-600">{analytics.conversion_rate}%</div>
          </div>
        </motion.div>
      )}

      {/* Journey Stages Pipeline */}
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.3 }}
        className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-5 shadow-xs"
      >
        <h2 className="text-xs font-bold uppercase tracking-wider text-neutral-400 mb-4">Journey Stages Pipeline</h2>
        <div className="overflow-x-auto pb-2">
          <div className="flex gap-2 min-w-max">
            {JOURNEY_STAGES.map((stage, idx) => {
              const sc = stageCounts.find((s) => s.stage === stage);
              const count = sc?.count ?? 0;
              const isLast = idx === JOURNEY_STAGES.length - 1;
              return (
                <div key={stage} className="flex items-center gap-2">
                  <div className="flex flex-col items-center w-28">
                    <div className="flex h-14 w-14 items-center justify-center rounded-full bg-indigo-50 dark:bg-indigo-950/40 border-2 border-indigo-200 dark:border-indigo-800 text-lg">
                      {STAGE_ICONS[stage] ?? '📌'}
                    </div>
                    <span className="text-[10px] font-semibold text-neutral-600 dark:text-neutral-400 mt-1.5 text-center leading-tight">
                      {stage}
                    </span>
                    <span className="text-xs font-bold text-indigo-600 dark:text-indigo-400 mt-0.5">
                      {count} guest{count !== 1 ? 's' : ''}
                    </span>
                  </div>
                  {!isLast && (
                    <ChevronRight className="h-4 w-4 text-neutral-300 dark:text-neutral-700 flex-shrink-0" />
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </motion.div>

      {/* Active Journeys + Pending Automations Row */}
      <div className="grid gap-6 md:grid-cols-2">
        {/* Active Journeys Table */}
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.35 }}
          className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 shadow-xs overflow-hidden"
        >
          <div className="px-4 py-3 border-b border-neutral-200 dark:border-neutral-800">
            <h2 className="text-xs font-bold uppercase tracking-wider text-neutral-400">Active Journeys</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-neutral-200 dark:border-neutral-800 bg-neutral-50/50 dark:bg-neutral-900/30 text-neutral-400">
                  <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Guest</th>
                  <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Stage</th>
                  <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Status</th>
                  <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 dark:divide-neutral-900">
                {activeJourneys.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-4 py-8 text-center text-neutral-400 text-xs">
                      No active journeys
                    </td>
                  </tr>
                ) : (
                  activeJourneys.map((j) => (
                    <tr key={j.id} className="hover:bg-neutral-50/50 dark:hover:bg-neutral-900/20 transition-colors">
                      <td className="px-4 py-3">
                        <div>
                          <div className="font-semibold text-neutral-900 dark:text-white text-sm">{j.guest_name}</div>
                          <div className="text-[10px] text-neutral-400 font-mono">{j.guest_phone}</div>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 dark:bg-indigo-950/30 text-indigo-700 dark:text-indigo-400 px-2 py-0.5 text-[10px] font-bold uppercase tracking-tight">
                          {j.current_stage}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full border text-[10px] font-bold uppercase tracking-tight ${
                          j.status === 'active'
                            ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-100 dark:border-emerald-900/40 text-emerald-700 dark:text-emerald-400'
                            : j.status === 'paused'
                              ? 'bg-amber-50 dark:bg-amber-950/30 border-amber-100 dark:border-amber-900/40 text-amber-700 dark:text-amber-400'
                              : 'bg-neutral-50 dark:bg-neutral-900/50 border-neutral-150 dark:border-neutral-800 text-neutral-600 dark:text-neutral-400'
                        }`}>
                          <span className={`h-1.5 w-1.5 rounded-full ${
                            j.status === 'active' ? 'bg-emerald-500' : j.status === 'paused' ? 'bg-amber-500' : 'bg-neutral-400'
                          }`} />
                          {j.status}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1">
                          {j.status === 'active' ? (
                            <button
                              onClick={() => performAction('pause', { guest_id: j.id, journey_id: j.id })}
                              disabled={actionLoading === `pause-${j.id}`}
                              className="rounded-lg border border-neutral-200 dark:border-neutral-800 p-1.5 hover:bg-amber-50 dark:hover:bg-amber-950/30 hover:border-amber-200 dark:hover:border-amber-800 disabled:opacity-40 transition-colors"
                              title="Pause journey"
                            >
                              <PauseCircle className="h-3.5 w-3.5 text-amber-500" />
                            </button>
                          ) : (
                            <button
                              onClick={() => performAction('resume', { guest_id: j.id, journey_id: j.id })}
                              disabled={actionLoading === `resume-${j.id}`}
                              className="rounded-lg border border-neutral-200 dark:border-neutral-800 p-1.5 hover:bg-emerald-50 dark:hover:bg-emerald-950/30 hover:border-emerald-200 dark:hover:border-emerald-800 disabled:opacity-40 transition-colors"
                              title="Resume journey"
                            >
                              <Play className="h-3.5 w-3.5 text-emerald-500" />
                            </button>
                          )}
                          <button
                            onClick={() => performAction('cancel', { guest_id: j.id, journey_id: j.id })}
                            disabled={actionLoading === `cancel-${j.id}`}
                            className="rounded-lg border border-neutral-200 dark:border-neutral-800 p-1.5 hover:bg-rose-50 dark:hover:bg-rose-950/30 hover:border-rose-200 dark:hover:border-rose-800 disabled:opacity-40 transition-colors"
                            title="Cancel journey"
                          >
                            <XCircle className="h-3.5 w-3.5 text-rose-500" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </motion.div>

        {/* Pending Automations */}
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.4 }}
          className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-5 shadow-xs"
        >
          <h2 className="text-xs font-bold uppercase tracking-wider text-neutral-400 mb-4">Pending Automations</h2>
          {pendingAutomations.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-32 gap-2">
              <CheckCircle2 className="h-6 w-6 text-emerald-400" />
              <p className="text-xs text-neutral-400">No pending automations</p>
            </div>
          ) : (
            <div className="space-y-2">
              {pendingAutomations.map((a) => (
                <div
                  key={a.id}
                  className="flex items-center justify-between rounded-lg border border-neutral-100 dark:border-neutral-800 bg-neutral-50/50 dark:bg-neutral-900/20 p-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="flex h-8 w-8 items-center justify-center rounded-full bg-blue-50 dark:bg-blue-950/30 text-blue-600 dark:text-blue-400 flex-shrink-0">
                      <Clock className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-neutral-900 dark:text-white truncate">{a.guest_name}</div>
                      <div className="text-[10px] text-neutral-400 font-mono">{a.automation_type} — {a.stage}</div>
                      <div className="text-[10px] text-neutral-400 font-mono">Triggers: {formatDateTime(a.trigger_at)}</div>
                    </div>
                  </div>
                  <button
                    onClick={() => performAction('skip', { automation_id: a.id })}
                    disabled={actionLoading === `skip-${a.id}`}
                    className="rounded-lg border border-neutral-200 dark:border-neutral-800 p-1.5 hover:bg-amber-50 dark:hover:bg-amber-950/30 disabled:opacity-40 transition-colors flex-shrink-0"
                    title="Skip automation"
                  >
                    <SkipForward className="h-3.5 w-3.5 text-amber-500" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </motion.div>
      </div>

      {/* Scheduled Messages Table */}
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.45 }}
        className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 shadow-xs overflow-hidden"
      >
        <div className="px-4 py-3 border-b border-neutral-200 dark:border-neutral-800 flex items-center justify-between">
          <h2 className="text-xs font-bold uppercase tracking-wider text-neutral-400">Scheduled Messages</h2>
          <span className="text-[10px] text-neutral-400 font-mono">{scheduledMessages.length} scheduled</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-neutral-200 dark:border-neutral-800 bg-neutral-50/50 dark:bg-neutral-900/30 text-neutral-400">
                <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Guest</th>
                <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Stage</th>
                <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Message Preview</th>
                <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Scheduled</th>
                <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Status</th>
                <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100 dark:divide-neutral-900">
              {scheduledMessages.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-neutral-400 text-xs">
                    No messages scheduled
                  </td>
                </tr>
              ) : (
                scheduledMessages.map((m) => (
                  <tr key={m.id} className="hover:bg-neutral-50/50 dark:hover:bg-neutral-900/20 transition-colors">
                    <td className="px-4 py-3">
                      <div>
                        <div className="font-semibold text-neutral-900 dark:text-white text-sm">{m.guest_name}</div>
                        <div className="text-[10px] text-neutral-400 font-mono">{m.guest_phone}</div>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 dark:bg-indigo-950/30 text-indigo-700 dark:text-indigo-400 px-2 py-0.5 text-[10px] font-bold uppercase tracking-tight">
                        {m.stage}
                      </span>
                    </td>
                    <td className="px-4 py-3 max-w-[200px]">
                      <p className="text-neutral-600 dark:text-neutral-400 truncate text-[11px] font-mono">{m.message_preview}</p>
                    </td>
                    <td className="px-4 py-3 text-neutral-500 font-mono text-[11px] whitespace-nowrap">
                      {formatDateTime(m.scheduled_at)}
                    </td>
                    <td className="px-4 py-3">
                      <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full border text-[10px] font-bold uppercase tracking-tight ${
                        m.status === 'scheduled'
                          ? 'bg-blue-50 dark:bg-blue-950/30 border-blue-100 dark:border-blue-900/40 text-blue-700 dark:text-blue-400'
                          : m.status === 'sent'
                            ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-100 dark:border-emerald-900/40 text-emerald-700 dark:text-emerald-400'
                            : m.status === 'failed'
                              ? 'bg-rose-50 dark:bg-rose-950/30 border-rose-100 dark:border-rose-900/40 text-rose-700 dark:text-rose-400'
                              : 'bg-amber-50 dark:bg-amber-950/30 border-amber-100 dark:border-amber-900/40 text-amber-700 dark:text-amber-400'
                      }`}>
                        <span className={`h-1.5 w-1.5 rounded-full ${
                          m.status === 'scheduled' ? 'bg-blue-500' : m.status === 'sent' ? 'bg-emerald-500' : m.status === 'failed' ? 'bg-rose-500' : 'bg-amber-500'
                        }`} />
                        {m.status}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1">
                        <button
                          onClick={() => performAction('skip', { message_id: m.id })}
                          disabled={actionLoading === `skip-${m.id}`}
                          className="rounded-lg border border-neutral-200 dark:border-neutral-800 p-1.5 hover:bg-amber-50 dark:hover:bg-amber-950/30 disabled:opacity-40 transition-colors"
                          title="Skip message"
                        >
                          <SkipForward className="h-3.5 w-3.5 text-amber-500" />
                        </button>
                        <button
                          onClick={() => performAction('resend', { message_id: m.id })}
                          disabled={actionLoading === `resend-${m.id}` || m.status === 'scheduled'}
                          className="rounded-lg border border-neutral-200 dark:border-neutral-800 p-1.5 hover:bg-emerald-50 dark:hover:bg-emerald-950/30 disabled:opacity-40 transition-colors"
                          title="Resend message"
                        >
                          <Send className="h-3.5 w-3.5 text-emerald-500" />
                        </button>
                        <button
                          onClick={() => {
                            const newTime = prompt('Enter new time (YYYY-MM-DD HH:MM):');
                            if (newTime) {
                              performAction('edit_time', { message_id: m.id, scheduled_at: newTime });
                            }
                          }}
                          className="rounded-lg border border-neutral-200 dark:border-neutral-800 p-1.5 hover:bg-blue-50 dark:hover:bg-blue-950/30 disabled:opacity-40 transition-colors"
                          title="Edit scheduled time"
                        >
                          <Edit3 className="h-3.5 w-3.5 text-blue-500" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </motion.div>

      {/* Failed Automations */}
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.5 }}
        className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 shadow-xs overflow-hidden"
      >
        <div className="px-4 py-3 border-b border-neutral-200 dark:border-neutral-800 flex items-center justify-between">
          <h2 className="text-xs font-bold uppercase tracking-wider text-neutral-400">Failed Automations</h2>
          <span className="text-[10px] text-neutral-400 font-mono">{failedAutomations.length} failed</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-neutral-200 dark:border-neutral-800 bg-neutral-50/50 dark:bg-neutral-900/30 text-neutral-400">
                <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Guest</th>
                <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Stage</th>
                <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Error</th>
                <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Failed At</th>
                <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Retries</th>
                <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100 dark:divide-neutral-900">
              {failedAutomations.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-neutral-400 text-xs">
                    No failed automations
                  </td>
                </tr>
              ) : (
                failedAutomations.map((f) => (
                  <tr key={f.id} className="hover:bg-neutral-50/50 dark:hover:bg-neutral-900/20 transition-colors">
                    <td className="px-4 py-3">
                      <span className="font-semibold text-neutral-900 dark:text-white text-sm">{f.guest_name}</span>
                    </td>
                    <td className="px-4 py-3">
                      <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 dark:bg-indigo-950/30 text-indigo-700 dark:text-indigo-400 px-2 py-0.5 text-[10px] font-bold uppercase tracking-tight">
                        {f.stage}
                      </span>
                    </td>
                    <td className="px-4 py-3 max-w-[250px]">
                      <div className="flex items-center gap-1.5">
                        <AlertTriangle className="h-3 w-3 text-rose-400 flex-shrink-0" />
                        <span className="text-[11px] text-rose-600 dark:text-rose-400 font-mono truncate">{f.error_message}</span>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-neutral-500 font-mono text-[11px] whitespace-nowrap">{formatDateTime(f.failed_at)}</td>
                    <td className="px-4 py-3">
                      <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full border text-[10px] font-bold uppercase tracking-tight bg-rose-50 dark:bg-rose-950/30 border-rose-100 dark:border-rose-900/40 text-rose-700 dark:text-rose-400">
                        {f.retry_count}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <button
                        onClick={() => performAction('resend', { automation_id: f.id })}
                        disabled={actionLoading === `resend-${f.id}`}
                        className="inline-flex items-center gap-1 rounded-lg border border-neutral-200 dark:border-neutral-800 px-2.5 py-1.5 text-[10px] font-semibold hover:bg-emerald-50 dark:hover:bg-emerald-950/30 hover:border-emerald-200 dark:hover:border-emerald-800 transition-colors disabled:opacity-40"
                      >
                        <RotateCcw className="h-3 w-3" /> Retry
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </motion.div>

      {/* Delivered Messages + Read Receipts Row */}
      <div className="grid gap-6 md:grid-cols-2">
        {/* Delivered Messages */}
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.55 }}
          className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 shadow-xs overflow-hidden"
        >
          <div className="px-4 py-3 border-b border-neutral-200 dark:border-neutral-800">
            <h2 className="text-xs font-bold uppercase tracking-wider text-neutral-400">Recently Delivered</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-neutral-200 dark:border-neutral-800 bg-neutral-50/50 dark:bg-neutral-900/30 text-neutral-400">
                  <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Guest</th>
                  <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Stage</th>
                  <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Message</th>
                  <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 dark:divide-neutral-900">
                {deliveredMessages.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-4 py-8 text-center text-neutral-400 text-xs">No delivered messages</td>
                  </tr>
                ) : (
                  deliveredMessages.map((d) => (
                    <tr key={d.id} className="hover:bg-neutral-50/50 dark:hover:bg-neutral-900/20 transition-colors">
                      <td className="px-4 py-3">
                        <span className="font-semibold text-neutral-900 dark:text-white text-sm">{d.guest_name}</span>
                      </td>
                      <td className="px-4 py-3">
                        <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 dark:bg-indigo-950/30 text-indigo-700 dark:text-indigo-400 px-2 py-0.5 text-[10px] font-bold uppercase tracking-tight">
                          {d.stage}
                        </span>
                      </td>
                      <td className="px-4 py-3 max-w-[200px]">
                        <p className="text-neutral-600 dark:text-neutral-400 truncate text-[11px] font-mono">{d.message}</p>
                      </td>
                      <td className="px-4 py-3 text-neutral-500 font-mono text-[11px] whitespace-nowrap">{formatDateTime(d.delivered_at)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </motion.div>

        {/* Read Receipts */}
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.6 }}
          className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 shadow-xs overflow-hidden"
        >
          <div className="px-4 py-3 border-b border-neutral-200 dark:border-neutral-800">
            <h2 className="text-xs font-bold uppercase tracking-wider text-neutral-400">Read Receipts</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-neutral-200 dark:border-neutral-800 bg-neutral-50/50 dark:bg-neutral-900/30 text-neutral-400">
                  <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Guest</th>
                  <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Stage</th>
                  <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Message</th>
                  <th className="px-4 py-3 font-semibold uppercase tracking-wider text-[10px]">Read At</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 dark:divide-neutral-900">
                {readReceipts.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-4 py-8 text-center text-neutral-400 text-xs">No read receipts</td>
                  </tr>
                ) : (
                  readReceipts.map((r) => (
                    <tr key={r.id} className="hover:bg-neutral-50/50 dark:hover:bg-neutral-900/20 transition-colors">
                      <td className="px-4 py-3">
                        <span className="font-semibold text-neutral-900 dark:text-white text-sm">{r.guest_name}</span>
                      </td>
                      <td className="px-4 py-3">
                        <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 dark:bg-indigo-950/30 text-indigo-700 dark:text-indigo-400 px-2 py-0.5 text-[10px] font-bold uppercase tracking-tight">
                          {r.stage}
                        </span>
                      </td>
                      <td className="px-4 py-3 max-w-[200px]">
                        <p className="text-neutral-600 dark:text-neutral-400 truncate text-[11px] font-mono">{r.message_preview}</p>
                      </td>
                      <td className="px-4 py-3 text-neutral-500 font-mono text-[11px] whitespace-nowrap">{formatDateTime(r.read_at)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </motion.div>
      </div>

      {/* Retry Queue + Dead Letter Queue Row */}
      <div className="grid gap-6 md:grid-cols-2">
        {/* Retry Queue */}
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.65 }}
          className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-5 shadow-xs"
        >
          <div className="flex items-center justify-between border-b border-neutral-100 dark:border-neutral-900 pb-3 mb-3">
            <h2 className="text-xs font-bold uppercase tracking-wider text-neutral-400">Retry Queue</h2>
            <span className="text-[10px] text-neutral-400 font-mono">{retryQueue.length} items</span>
          </div>
          {retryQueue.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-32 gap-2">
              <CheckCircle2 className="h-6 w-6 text-emerald-400" />
              <p className="text-xs text-neutral-400">Retry queue is empty</p>
            </div>
          ) : (
            <div className="space-y-2">
              {retryQueue.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between rounded-lg border border-neutral-100 dark:border-neutral-800 bg-amber-50/30 dark:bg-amber-950/10 p-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="flex h-8 w-8 items-center justify-center rounded-full bg-amber-100 dark:bg-amber-950/40 text-amber-600 dark:text-amber-400 flex-shrink-0">
                      <RotateCcw className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-neutral-900 dark:text-white truncate">{item.guest_name}</div>
                      <div className="text-[10px] text-neutral-400 font-mono truncate">{item.item_type}</div>
                      <div className="flex items-center gap-1.5 mt-0.5">
                        <span className="text-[10px] text-rose-500 font-mono truncate">{item.error}</span>
                      </div>
                      <div className="text-[10px] text-neutral-400 font-mono">
                        Attempt {item.retry_count}/{item.max_retries}
                      </div>
                    </div>
                  </div>
                  <button
                    onClick={() => performAction('resend', { queue_item_id: item.id })}
                    disabled={actionLoading === `resend-${item.id}`}
                    className="inline-flex items-center gap-1 rounded-lg border border-amber-200 dark:border-amber-800 px-2.5 py-1.5 text-[10px] font-semibold hover:bg-amber-50 dark:hover:bg-amber-950/30 transition-colors disabled:opacity-40 flex-shrink-0"
                  >
                    <RefreshCw className={`h-3 w-3 ${actionLoading === `resend-${item.id}` ? 'animate-spin' : ''}`} /> Retry
                  </button>
                </div>
              ))}
            </div>
          )}
        </motion.div>

        {/* Dead Letter Queue */}
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.7 }}
          className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-5 shadow-xs"
        >
          <div className="flex items-center justify-between border-b border-neutral-100 dark:border-neutral-900 pb-3 mb-3">
            <h2 className="text-xs font-bold uppercase tracking-wider text-neutral-400">Dead Letter Queue</h2>
            <span className="text-[10px] text-neutral-400 font-mono">{deadLetters.length} items</span>
          </div>
          {deadLetters.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-32 gap-2">
              <CheckCircle2 className="h-6 w-6 text-emerald-400" />
              <p className="text-xs text-neutral-400">Dead letter queue is empty</p>
            </div>
          ) : (
            <div className="space-y-2">
              {deadLetters.map((dl) => (
                <div
                  key={dl.id}
                  className="flex items-center justify-between rounded-lg border border-neutral-100 dark:border-neutral-800 bg-rose-50/30 dark:bg-rose-950/10 p-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="flex h-8 w-8 items-center justify-center rounded-full bg-rose-100 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 flex-shrink-0">
                      <AlertTriangle className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-neutral-900 dark:text-white truncate">{dl.guest_name}</div>
                      <div className="text-[10px] text-neutral-400 font-mono truncate">{dl.item_type}</div>
                      <div className="flex items-center gap-1.5 mt-0.5">
                        <span className="text-[10px] text-rose-500 font-mono truncate">{dl.error}</span>
                      </div>
                      <div className="text-[10px] text-neutral-400 font-mono">
                        Final attempt: {formatDateTime(dl.final_attempt)}
                      </div>
                    </div>
                  </div>
                  <button
                    onClick={() => performAction('resend', { dead_letter_id: dl.id })}
                    disabled={actionLoading === `resend-${dl.id}`}
                    className="inline-flex items-center gap-1 rounded-lg border border-rose-200 dark:border-rose-800 px-2.5 py-1.5 text-[10px] font-semibold hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors disabled:opacity-40 flex-shrink-0"
                  >
                    <RotateCcw className="h-3 w-3" /> Retry
                  </button>
                </div>
              ))}
            </div>
          )}
        </motion.div>
      </div>
    </div>
  );
}
