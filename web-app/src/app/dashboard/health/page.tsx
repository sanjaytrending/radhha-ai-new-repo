'use client';

import React, { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import {
  Activity,
  Database,
  Server,
  Wifi,
  Cpu,
  Layers,
  RefreshCw,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  BarChart3,
  Users,
  MessageSquare,
  Zap,
  Clock,
  ChevronRight,
  Radio,
  Building,
  Calendar
} from 'lucide-react';

interface HealthComponent {
  status: string;
  latency_ms?: number;
  error?: string;
  pool?: any;
  connected_clients?: number;
  active_rooms?: number;
  uptime?: number;
  ai_providers?: Record<string, string>;
  background_scheduler?: any;
  queue_processing?: any;
}

interface HealthResponse {
  status: string;
  timestamp: string;
  components: Record<string, HealthComponent>;
}

interface ParsedMetric {
  name: string;
  labels: Record<string, string>;
  value: number;
}

interface MetricsData {
  activeHotels: number;
  totalGuests: number;
  activeBookings: number;
  retryDepth: number;
  dlqDepth: number;
  aiTokens: Record<string, number>;
  aiCosts: Record<string, number>;
  whatsappMessages: Record<string, number>;
  dbPool: { idle: number; active: number; total: number };
  redisConnected: number;
  wsConnections: number;
  campaigns: Record<string, number>;
  workers: Record<string, number>;
  uptime: number;
}

interface QueueStats {
  retry_queue: { pending: number; processing: number; completed: number; failed: number; dead: number };
  dead_letter_queue: { pending: number; processing: number; resolved: number; dead: number };
}

function parsePrometheusLine(line: string): { name: string; labels: Record<string, string>; value: number } | null {
  const metricRegex = /^(\w+)\{(.+?)\}\s+([\d.eE+-]+)$/;
  const simpleRegex = /^(\w+)\s+([\d.eE+-]+)$/;
  let match = line.match(metricRegex);
  if (match) {
    const name = match[1];
    const labelStr = match[2];
    const value = parseFloat(match[3]);
    const labels: Record<string, string> = {};
    const labelRegex = /(\w+)="([^"]*)"/g;
    let lm;
    while ((lm = labelRegex.exec(labelStr)) !== null) {
      labels[lm[1]] = lm[2];
    }
    return { name, labels, value };
  }
  match = line.match(simpleRegex);
  if (match) {
    return { name: match[1], labels: {}, value: parseFloat(match[2]) };
  }
  return null;
}

function parseMetrics(text: string): MetricsData {
  const metrics: ParsedMetric[] = [];
  for (const line of text.split('\n')) {
    const parsed = parsePrometheusLine(line);
    if (parsed) {
      metrics.push(parsed);
    }
  }

  const data: MetricsData = {
    activeHotels: 0,
    totalGuests: 0,
    activeBookings: 0,
    retryDepth: 0,
    dlqDepth: 0,
    aiTokens: {},
    aiCosts: {},
    whatsappMessages: {},
    dbPool: { idle: 0, active: 0, total: 0 },
    redisConnected: 0,
    wsConnections: 0,
    campaigns: {},
    workers: {},
    uptime: 0,
  };

  for (const m of metrics) {
    if (m.name === 'radha_active_hotels') data.activeHotels = m.value;
    else if (m.name === 'radha_total_guests') data.totalGuests = m.value;
    else if (m.name === 'radha_active_bookings') data.activeBookings = m.value;
    else if (m.name === 'radha_uptime_seconds') data.uptime = m.value;
    else if (m.name === 'radha_redis_connected') data.redisConnected = m.value;
    else if (m.name === 'radha_websocket_connections') data.wsConnections = m.value;
    else if (m.name === 'radha_queue_depth' && m.labels.queue === 'retry') data.retryDepth = m.value;
    else if (m.name === 'radha_queue_depth' && m.labels.queue === 'dead_letter') data.dlqDepth = m.value;
    else if (m.name === 'radha_ai_tokens_total' && m.labels.provider) data.aiTokens[m.labels.provider] = m.value;
    else if (m.name === 'radha_ai_cost_total' && m.labels.provider) data.aiCosts[m.labels.provider] = m.value;
    else if (m.name === 'radha_whatsapp_messages_total' && m.labels.status) data.whatsappMessages[m.labels.status] = m.value;
    else if (m.name === 'radha_db_connection_pool' && m.labels.state === 'idle') data.dbPool.idle = m.value;
    else if (m.name === 'radha_db_connection_pool' && m.labels.state === 'active') data.dbPool.active = m.value;
    else if (m.name === 'radha_db_connection_pool' && m.labels.state === 'total') data.dbPool.total = m.value;
    else if (m.name === 'radha_campaigns_total' && m.labels.status) data.campaigns[m.labels.status] = m.value;
    else if (m.name === 'radha_worker_tasks_total' && m.labels.status) data.workers[m.labels.status] = m.value;
  }

  return data;
}

function getStatusColor(status: string): string {
  switch (status?.toLowerCase()) {
    case 'up':
    case 'online':
    case 'healthy':
    case 'configured':
      return 'text-emerald-400';
    case 'degraded':
    case 'bypassed':
    case 'unconfigured':
      return 'text-amber-400';
    case 'down':
    case 'offline':
    case 'error':
      return 'text-rose-400';
    default:
      return 'text-zinc-500';
  }
}

function getStatusBg(status: string): string {
  switch (status?.toLowerCase()) {
    case 'up':
    case 'online':
    case 'healthy':
    case 'configured':
      return 'bg-emerald-500/10 border-emerald-500/20';
    case 'degraded':
    case 'bypassed':
    case 'unconfigured':
      return 'bg-amber-500/10 border-amber-500/20';
    case 'down':
    case 'offline':
    case 'error':
      return 'bg-rose-500/10 border-rose-500/20';
    default:
      return 'bg-zinc-500/10 border-zinc-500/20';
  }
}

function getStatusIcon(status: string) {
  switch (status?.toLowerCase()) {
    case 'up':
    case 'online':
    case 'healthy':
    case 'configured':
      return <CheckCircle2 className="h-4 w-4 text-emerald-400" />;
    case 'degraded':
    case 'bypassed':
    case 'unconfigured':
      return <AlertTriangle className="h-4 w-4 text-amber-400" />;
    case 'down':
    case 'offline':
    case 'error':
      return <XCircle className="h-4 w-4 text-rose-400" />;
    default:
      return <Radio className="h-4 w-4 text-zinc-500" />;
  }
}

function formatUptime(seconds: number): string {
  const d = Math.floor(seconds / 86400);
  const h = Math.floor((seconds % 86400) / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  const parts: string[] = [];
  if (d > 0) parts.push(`${d}d`);
  if (h > 0) parts.push(`${h}h`);
  if (m > 0) parts.push(`${m}m`);
  parts.push(`${s}s`);
  return parts.join(' ');
}

export default function HealthDashboard() {
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [metrics, setMetrics] = useState<MetricsData | null>(null);
  const [queueStats, setQueueStats] = useState<QueueStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  async function fetchAll() {
    try {
      setRefreshing(true);

      const [healthRes, metricsRes] = await Promise.all([
        fetch('/api/health'),
        fetch('/api/metrics'),
      ]);

      if (healthRes.ok) {
        const healthData = await healthRes.json();
        setHealth(healthData);
      }

      if (metricsRes.ok) {
        const metricsText = await metricsRes.text();
        setMetrics(parseMetrics(metricsText));
      }

      const queueRes = await fetch('/api/queue/stats');
      if (queueRes.ok) {
        const queueData = await queueRes.json();
        if (queueData.success) {
          setQueueStats(queueData.stats);
        }
      }
    } catch (err) {
      console.error('[Health Dashboard Fetch Error]:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }

  useEffect(() => {
    fetchAll();
    const interval = setInterval(fetchAll, 15000);
    return () => clearInterval(interval);
  }, []);

  if (loading) {
    return (
      <div className="flex h-[60vh] items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <RefreshCw className="h-8 w-8 animate-spin text-zinc-400" />
          <span className="text-sm text-zinc-500 font-mono">Querying system health monitors...</span>
        </div>
      </div>
    );
  }

  const overallStatus = health?.status ?? 'UNKNOWN';
  const components = health?.components ?? {};
  const m = metrics;

  const errorRate = m && (m.whatsappMessages.sent || 0) > 0
    ? Math.round(((m.whatsappMessages.failed || 0) / (m.whatsappMessages.sent || 1)) * 100)
    : 0;

  return (
    <div className="space-y-8 text-zinc-100 p-1">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between border-b border-zinc-900 pb-5">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-white flex items-center gap-2.5">
            <Activity className="h-5.5 w-5.5 text-indigo-400" />
            System Health
          </h1>
          <p className="text-xs text-zinc-500 mt-1">Real-time platform health monitoring, component status, and observability metrics.</p>
        </div>

        <button
          onClick={fetchAll}
          disabled={refreshing}
          className="self-start sm:self-center flex items-center gap-2 rounded-lg border border-zinc-800 bg-zinc-950 hover:bg-zinc-900 px-3.5 py-2 text-xs font-semibold text-zinc-300 hover:text-white transition-colors disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
          {refreshing ? 'Refreshing...' : 'Live Refresh'}
        </button>
      </div>

      {/* Overall Status Banner */}
      <motion.div
        initial={{ opacity: 0, y: -10 }}
        animate={{ opacity: 1, y: 0 }}
        className={`rounded-xl border p-5 flex items-center gap-4 ${getStatusBg(overallStatus)}`}
      >
        {getStatusIcon(overallStatus)}
        <div className="flex-1">
          <span className="text-sm font-bold uppercase tracking-wider block">
            System Status: <span className={getStatusColor(overallStatus)}>{overallStatus}</span>
          </span>
          <span className="text-[10px] text-zinc-500 font-mono mt-0.5 block">
            Last checked: {health?.timestamp ? new Date(health.timestamp).toLocaleString() : 'N/A'} &middot;
            Uptime: {m ? formatUptime(m.uptime) : 'N/A'}
          </span>
        </div>
      </motion.div>

      {/* Stats Row */}
      {m && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <div className="bg-zinc-950 border border-zinc-800/80 rounded-xl p-4">
            <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-400 flex items-center gap-1.5">
              <Building className="h-3 w-3" /> Active Hotels
            </span>
            <p className="text-xl font-black text-white mt-1">{m.activeHotels}</p>
          </div>
          <div className="bg-zinc-950 border border-zinc-800/80 rounded-xl p-4">
            <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-400 flex items-center gap-1.5">
              <Users className="h-3 w-3" /> Total Guests
            </span>
            <p className="text-xl font-black text-white mt-1">{m.totalGuests.toLocaleString()}</p>
          </div>
          <div className="bg-zinc-950 border border-zinc-800/80 rounded-xl p-4">
            <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-400 flex items-center gap-1.5">
              <Calendar className="h-3 w-3" /> Active Bookings
            </span>
            <p className="text-xl font-black text-white mt-1">{m.activeBookings}</p>
          </div>
          <div className="bg-zinc-950 border border-zinc-800/80 rounded-xl p-4">
            <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-400 flex items-center gap-1.5">
              <Wifi className="h-3 w-3" /> WS Connections
            </span>
            <p className="text-xl font-black text-white mt-1">{m.wsConnections}</p>
          </div>
        </div>
      )}

      {/* Component Status Grid */}
      <div>
        <h2 className="text-sm font-bold text-white uppercase tracking-wider mb-4 flex items-center gap-2">
          <Server className="h-4 w-4 text-indigo-400" />
          Component Status
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {Object.entries(components).map(([name, comp]) => {
            const status = typeof comp === 'object' ? (comp.status || 'unknown') : 'unknown';
            return (
              <motion.div
                key={name}
                whileHover={{ y: -2 }}
                className={`rounded-xl border p-4 ${getStatusBg(status)}`}
              >
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">{name.replace(/_/g, ' ')}</span>
                  {getStatusIcon(status)}
                </div>
                <div className="flex items-center gap-2">
                  <span className={`text-xs font-bold ${getStatusColor(status)}`}>{status.toUpperCase()}</span>
                  {comp.latency_ms !== undefined && comp.latency_ms >= 0 && (
                    <span className="text-[10px] text-zinc-500 font-mono">{comp.latency_ms}ms</span>
                  )}
                </div>
                {comp.error && (
                  <p className="text-[10px] text-rose-400 mt-2 font-mono truncate">{comp.error}</p>
                )}
                {comp.connected_clients !== undefined && (
                  <p className="text-[10px] text-zinc-500 mt-2">Clients: {comp.connected_clients} &middot; Rooms: {comp.active_rooms}</p>
                )}
                {comp.queue_processing && (
                  <div className="flex gap-3 mt-2 text-[10px] text-zinc-500 font-mono">
                    <span>Q:{comp.queue_processing.queued_jobs}</span>
                    <span>P:{comp.queue_processing.processing_jobs}</span>
                    <span>F:{comp.queue_processing.failed_jobs}</span>
                  </div>
                )}
              </motion.div>
            );
          })}
        </div>
      </div>

      {/* Middle Row: Queue Gauge + Error Rate + Workers */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {/* Queue Depth Gauge */}
        <div className="bg-zinc-950 border border-zinc-800/80 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-400 flex items-center gap-1.5">
              <Layers className="h-3.5 w-3.5" /> Queue Depth
            </span>
            <span className="text-[10px] text-zinc-500 font-mono">
              {((m?.retryDepth ?? 0) + (m?.dlqDepth ?? 0)) > 0 ? 'ACTIVE' : 'CLEAR'}
            </span>
          </div>

          <div className="space-y-3">
            <div>
              <div className="flex justify-between text-xs text-zinc-400 mb-1">
                <span>Retry Queue</span>
                <span className="font-mono font-bold text-white">{m?.retryDepth ?? 0}</span>
              </div>
              <div className="w-full bg-zinc-900 rounded-full h-2.5">
                <div
                  className="h-2.5 rounded-full bg-amber-500 transition-all duration-500"
                  style={{ width: `${Math.min(100, ((m?.retryDepth ?? 0) / 50) * 100)}%` }}
                />
              </div>
            </div>
            <div>
              <div className="flex justify-between text-xs text-zinc-400 mb-1">
                <span>Dead Letter Queue</span>
                <span className="font-mono font-bold text-white">{m?.dlqDepth ?? 0}</span>
              </div>
              <div className="w-full bg-zinc-900 rounded-full h-2.5">
                <div
                  className="h-2.5 rounded-full bg-rose-500 transition-all duration-500"
                  style={{ width: `${Math.min(100, ((m?.dlqDepth ?? 0) / 20) * 100)}%` }}
                />
              </div>
            </div>
          </div>

          {queueStats && (
            <div className="pt-2 border-t border-zinc-900">
              <div className="grid grid-cols-3 gap-2 text-center">
                <div>
                  <p className="text-[10px] text-zinc-500">Retry Pending</p>
                  <p className="text-sm font-bold font-mono text-white">{queueStats.retry_queue.pending}</p>
                </div>
                <div>
                  <p className="text-[10px] text-zinc-500">DLQ Pending</p>
                  <p className="text-sm font-bold font-mono text-white">{queueStats.dead_letter_queue.pending}</p>
                </div>
                <div>
                  <p className="text-[10px] text-zinc-500">DLQ Dead</p>
                  <p className="text-sm font-bold font-mono text-rose-400">{queueStats.dead_letter_queue.dead}</p>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Error Rate Chart */}
        <div className="bg-zinc-950 border border-zinc-800/80 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-400 flex items-center gap-1.5">
              <BarChart3 className="h-3.5 w-3.5" /> Error Rate
            </span>
            <span className={`text-[10px] font-bold font-mono ${errorRate > 5 ? 'text-rose-400' : 'text-emerald-400'}`}>
              {errorRate}%
            </span>
          </div>

          {/* CSS Bar Chart */}
          <div className="space-y-2">
            {m && Object.entries(m.whatsappMessages).map(([status, count]) => {
              const total = Object.values(m.whatsappMessages).reduce((a, b) => a + b, 0) || 1;
              const pct = (count / total) * 100;
              const barColor = status === 'failed' ? 'bg-rose-500' : status === 'sent' ? 'bg-blue-500' : status === 'delivered' ? 'bg-emerald-500' : 'bg-violet-500';
              return (
                <div key={status} className="flex items-center gap-2">
                  <span className="w-16 text-[10px] text-zinc-500 uppercase font-mono">{status}</span>
                  <div className="flex-1 bg-zinc-900 rounded-full h-2">
                    <div className={`h-2 rounded-full ${barColor} transition-all duration-500`} style={{ width: `${pct}%` }} />
                  </div>
                  <span className="w-12 text-[10px] text-right text-zinc-400 font-mono">{count}</span>
                </div>
              );
            })}
            {(!m || Object.keys(m.whatsappMessages).length === 0) && (
              <p className="text-xs text-zinc-500 text-center py-4">No WhatsApp message data</p>
            )}
          </div>

          <div className="pt-2 border-t border-zinc-900">
            <div className="flex items-center gap-2 text-[10px] text-zinc-500">
              <AlertTriangle className="h-3 w-3 text-rose-400" />
              Failure rate across all message channels
            </div>
          </div>
        </div>

        {/* Worker Status */}
        <div className="bg-zinc-950 border border-zinc-800/80 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-400 flex items-center gap-1.5">
              <Zap className="h-3.5 w-3.5" /> Worker Tasks
            </span>
            <span className="text-[10px] text-zinc-500 font-mono">trigger.dev</span>
          </div>

          {m && Object.entries(m.workers).length > 0 ? (
            <div className="space-y-3">
              {Object.entries(m.workers).map(([status, count]) => {
                const total = Object.values(m.workers).reduce((a, b) => a + b, 0) || 1;
                const pct = (count / total) * 100;
                const barColor = status === 'failed' ? 'bg-rose-500' : status === 'running' ? 'bg-amber-500' : 'bg-emerald-500';
                return (
                  <div key={status} className="flex items-center gap-2">
                    <span className="w-16 text-[10px] text-zinc-500 uppercase font-mono">{status}</span>
                    <div className="flex-1 bg-zinc-900 rounded-full h-2">
                      <div className={`h-2 rounded-full ${barColor} transition-all duration-500`} style={{ width: `${pct}%` }} />
                    </div>
                    <span className="w-16 text-[10px] text-right text-zinc-400 font-mono">{count}</span>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="flex items-center justify-center py-6 text-xs text-zinc-500">
              No worker data available
            </div>
          )}

          <div className="pt-2 border-t border-zinc-900">
            <div className="grid grid-cols-2 gap-2 text-center text-[10px]">
              <div>
                <p className="text-zinc-500">DB Pool Active</p>
                <p className="text-sm font-bold font-mono text-white">{m?.dbPool.active ?? 0}</p>
              </div>
              <div>
                <p className="text-zinc-500">DB Pool Idle</p>
                <p className="text-sm font-bold font-mono text-white">{m?.dbPool.idle ?? 0}</p>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* AI & Campaigns Row */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* AI Token Usage */}
        <div className="bg-zinc-950 border border-zinc-800/80 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-400 flex items-center gap-1.5">
              <Cpu className="h-3.5 w-3.5" /> AI Token Usage
            </span>
          </div>
          {m && Object.entries(m.aiTokens).length > 0 ? (
            <div className="space-y-3">
              {Object.entries(m.aiTokens).map(([provider, tokens]) => {
                const total = Object.values(m.aiTokens).reduce((a, b) => a + b, 0) || 1;
                const pct = (tokens / total) * 100;
                const cost = m.aiCosts[provider] || 0;
                return (
                  <div key={provider} className="flex items-center gap-3">
                    <span className="w-16 text-[10px] text-zinc-400 uppercase font-mono">{provider}</span>
                    <div className="flex-1 bg-zinc-900 rounded-full h-2.5">
                      <div className="h-2.5 rounded-full bg-indigo-500 transition-all duration-500" style={{ width: `${pct}%` }} />
                    </div>
                    <span className="w-20 text-[10px] text-right text-zinc-400 font-mono">{tokens.toLocaleString()}</span>
                    <span className="w-14 text-[10px] text-right text-emerald-400 font-mono">${cost.toFixed(2)}</span>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="flex items-center justify-center py-6 text-xs text-zinc-500">
              No AI token data available
            </div>
          )}
        </div>

        {/* Campaigns & Active Connections */}
        <div className="bg-zinc-950 border border-zinc-800/80 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-400 flex items-center gap-1.5">
              <MessageSquare className="h-3.5 w-3.5" /> Campaigns & Connections
            </span>
          </div>

          <div className="space-y-3">
            {m && Object.entries(m.campaigns).length > 0 && (
              <div>
                <p className="text-[10px] text-zinc-500 mb-2 uppercase font-bold">Campaigns by Status</p>
                <div className="flex flex-wrap gap-2">
                  {Object.entries(m.campaigns).map(([status, count]) => (
                    <span
                      key={status}
                      className={`text-[10px] px-2 py-1 rounded font-mono font-bold border ${
                        status === 'active' ? 'text-emerald-400 bg-emerald-950/30 border-emerald-900/50' :
                        status === 'draft' ? 'text-zinc-400 bg-zinc-950/30 border-zinc-800' :
                        status === 'scheduled' ? 'text-blue-400 bg-blue-950/30 border-blue-900/50' :
                        'text-zinc-400 bg-zinc-950/30 border-zinc-800'
                      }`}
                    >
                      {status}: {count}
                    </span>
                  ))}
                </div>
              </div>
            )}

            <div className="pt-2 border-t border-zinc-900">
              <p className="text-[10px] text-zinc-500 mb-2 uppercase font-bold">Active Connections</p>
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="bg-zinc-900/50 rounded-lg p-2">
                  <p className="text-[10px] text-zinc-500">Redis</p>
                  <p className={`text-sm font-bold font-mono ${m?.redisConnected ? 'text-emerald-400' : 'text-rose-400'}`}>
                    {m?.redisConnected ? 'UP' : 'DOWN'}
                  </p>
                </div>
                <div className="bg-zinc-900/50 rounded-lg p-2">
                  <p className="text-[10px] text-zinc-500">WebSocket</p>
                  <p className="text-sm font-bold font-mono text-white">{m?.wsConnections ?? 0}</p>
                </div>
                <div className="bg-zinc-900/50 rounded-lg p-2">
                  <p className="text-[10px] text-zinc-500">DB Pool</p>
                  <p className="text-sm font-bold font-mono text-white">{m?.dbPool.total ?? 0}</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Recent Alerts Section */}
      <div>
        <h2 className="text-sm font-bold text-white uppercase tracking-wider mb-4 flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 text-amber-400" />
          Recent Alerts & Warnings
        </h2>
        <div className="bg-zinc-950 border border-zinc-800/80 rounded-xl divide-y divide-zinc-900">
          {(() => {
            const alerts: { type: string; message: string; timestamp?: string }[] = [];

            if (overallStatus === 'DOWN' || overallStatus === 'DEGRADED') {
              alerts.push({ type: 'warning', message: `System status is ${overallStatus}`, timestamp: health?.timestamp });
            }

            for (const [name, comp] of Object.entries(components)) {
              const status = typeof comp === 'object' ? (comp.status || 'unknown') : 'unknown';
              if (status === 'DOWN' || status === 'error' || status === 'offline') {
                alerts.push({ type: 'error', message: `${name.replace(/_/g, ' ')} is ${status}${comp.error ? ': ' + comp.error : ''}`, timestamp: health?.timestamp });
              } else if (status === 'DEGRADED' || status === 'BYPASSED') {
                alerts.push({ type: 'warning', message: `${name.replace(/_/g, ' ')} is ${status}`, timestamp: health?.timestamp });
              }
            }

            if (errorRate > 5) {
              alerts.push({ type: 'error', message: `WhatsApp error rate is ${errorRate}% (threshold: 5%)` });
            }

            if ((m?.dlqDepth ?? 0) > 0) {
              alerts.push({ type: 'warning', message: `Dead letter queue has ${m?.dlqDepth} unresolved messages` });
            }

            if (alerts.length === 0) {
              alerts.push({ type: 'info', message: 'All systems operational. No active alerts.' });
            }

            return alerts.map((alert, i) => (
              <div key={i} className="flex items-start gap-3 p-4">
                {alert.type === 'error' ? (
                  <XCircle className="h-4 w-4 text-rose-400 shrink-0 mt-0.5" />
                ) : alert.type === 'warning' ? (
                  <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
                ) : (
                  <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
                )}
                <div className="flex-1 min-w-0">
                  <p className="text-xs text-zinc-300">{alert.message}</p>
                  {alert.timestamp && (
                    <p className="text-[10px] text-zinc-500 mt-0.5 font-mono">{new Date(alert.timestamp).toLocaleString()}</p>
                  )}
                </div>
                <ChevronRight className="h-3.5 w-3.5 text-zinc-600 shrink-0" />
              </div>
            ));
          })()}
        </div>
      </div>
    </div>
  );
}
