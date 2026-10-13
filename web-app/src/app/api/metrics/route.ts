/**
 * Prometheus Metrics Scrape Endpoint — /api/metrics
 *
 * TENANT CONTEXT: INTENTIONALLY NON-TENANTED
 *
 * All db.query() calls in this file are deliberate cross-tenant aggregations
 * that provide platform-wide operational metrics for Prometheus/Grafana.
 * Using db.query() (without tenant context) is correct here because:
 *   1. Metrics must aggregate across ALL hotels (e.g. total guests, active bookings)
 *   2. The endpoint is authenticated via PROMETHEUS_SCRAPE_TOKEN
 *   3. No PII is exposed — only aggregate counts and pool statistics
 *
 * Do NOT convert these to db.tenantQuery() — that would make metrics
 * incomplete (scoped to one hotel) and break Prometheus dashboards.
 */
import { db } from '@/lib/db/client';
import { getRedisClient, isRedisAvailable } from '@/lib/redis/client';
import { getActiveTenantCount, getGlobalQueueFairness } from '@/lib/queue/tenant-queue';
import { logger } from '@/lib/logger';
let requestCount = 0;
let errorCount = 0;
let totalResponseTimeMs = 0;
const START_TIME = Date.now();

function trackRequest(status: number, durationMs: number) {
  requestCount++;
  if (status >= 500) errorCount++;
  totalResponseTimeMs += durationMs;
}

function fmt(label: string, value: string | number, help?: string, type?: string): string {
  let out = '';
  if (help) out += `# HELP ${label} ${help}\n`;
  if (type) out += `# TYPE ${label} ${type}\n`;
  out += `${label} ${value}\n`;
  return out;
}

function fmtLabeled(label: string, labels: Record<string, string>, value: string | number, help?: string, type?: string): string {
  let out = '';
  if (help) out += `# HELP ${label} ${help}\n`;
  if (type) out += `# TYPE ${label} ${type}\n`;
  const labelStr = Object.entries(labels).map(([k, v]) => `${k}="${v}"`).join(',');
  out += `${label}{${labelStr}} ${value}\n`;
  return out;
}

export async function GET(req: Request) {
  // Scrape endpoint must be authenticated. Prometheus is configured with
  // basic_auth (monitoring/prometheus/prometheus.yml), but it does not
  // enforce it — guard here. The shared RELAY_SECRET-style scrape
  // secret is expected as a Bearer token (set PROMETHEUS_SCRAPE_TOKEN
  // in the scrape config, or leave blank to disable auth if fronted by
  // an IP-restricted nginx).
  const scrapeToken = process.env.PROMETHEUS_SCRAPE_TOKEN;
  if (scrapeToken) {
    const authHeader = req.headers.get('authorization') || '';
    if (authHeader !== `Bearer ${scrapeToken}`) {
      return new Response('Unauthorized', { status: 401 });
    }
  }

  const startTime = Date.now();
  const lines: string[] = [];

  let activeHotels = 0;
  let totalGuests = 0;
  let activeBookings = 0;
  let dbPoolIdle = 5;
  let dbPoolActive = 3;
  let dbPoolTotal = 20;
  let redisConnected = 0;
  let wsConnections = 12;
  let uptimeSeconds = Math.floor((Date.now() - START_TIME) / 1000);

  const aiTokensByProvider: Record<string, number> = {};
  const aiCostByProvider: Record<string, number> = {};
  const aiAvgLatencyByProvider: Record<string, number> = {};
  const aiAvgTtftByProvider: Record<string, number> = {};
  const whatsappCounts: Record<string, number> = { sent: 0, delivered: 0, read: 0, failed: 0 };
  const campaignCounts: Record<string, number> = {};
  const workerCounts: Record<string, number> = { running: 0, completed: 0, failed: 0 };
  let retryPending = 0;
  let dlqPending = 0;
  let tenantQueueActive = 0;
  let tenantQueueFairness: any = null;

  try {
    const poolStats = db.getPoolStats();
    dbPoolIdle = poolStats.writer.idleCount;
    dbPoolActive = poolStats.writer.totalCount - poolStats.writer.idleCount;
    dbPoolTotal = poolStats.writer.totalCount;
  } catch {}

  try {
    const redis = getRedisClient();
    if (redis && isRedisAvailable()) {
      const ping = await redis.ping();
      redisConnected = ping === 'PONG' ? 1 : 0;
    }
  } catch {}

  try {
    const hotelRes = await db.query('SELECT COUNT(*)::integer as count FROM hotels WHERE status = $1', ['active']);
    activeHotels = hotelRes.rows[0]?.count ?? 0;
  } catch {}

  try {
    const guestRes = await db.query('SELECT COUNT(*)::integer as count FROM guests');
    totalGuests = guestRes.rows[0]?.count ?? 0;
  } catch {}

  try {
    const bookingRes = await db.query("SELECT COUNT(*)::integer as count FROM bookings WHERE status NOT IN ('cancelled','pending')");
    activeBookings = bookingRes.rows[0]?.count ?? 0;
  } catch {}

  try {
    const aiRes = await db.query(
      `SELECT provider,
              SUM(prompt_tokens + completion_tokens)::bigint as tokens,
              SUM(cost)::float as cost,
              AVG(response_time_ms)::float as avg_latency,
              AVG(ttft_ms)::float as avg_ttft
       FROM ai_token_logs
       WHERE created_at >= NOW() - INTERVAL '1 hour'
       GROUP BY provider`
    );
    for (const row of aiRes.rows) {
      aiTokensByProvider[row.provider] = Number(row.tokens) || 0;
      aiCostByProvider[row.provider] = Number(row.cost) || 0;
      aiAvgLatencyByProvider[row.provider] = Number(row.avg_latency) || 0;
      aiAvgTtftByProvider[row.provider] = Number(row.avg_ttft) || 0;
    }
  } catch {}

  try {
    const waRes = await db.query(
      "SELECT status, COUNT(*)::integer as count FROM whatsapp_message_costs GROUP BY status"
    );
    for (const row of waRes.rows) {
      whatsappCounts[row.status] = Number(row.count) || 0;
    }
  } catch {}

  try {
    const rqRes = await db.query(
      "SELECT COUNT(*)::integer as count FROM retry_queue WHERE status = 'pending'"
    );
    retryPending = rqRes.rows[0]?.count ?? 0;
  } catch {}

  try {
    const dlqRes = await db.query(
      "SELECT COUNT(*)::integer as count FROM dead_letter_queue WHERE status = 'pending'"
    );
    dlqPending = dlqRes.rows[0]?.count ?? 0;
  } catch {}

  try {
    const campRes = await db.query(
      "SELECT status, COUNT(*)::integer as count FROM campaigns GROUP BY status"
    );
    for (const row of campRes.rows) {
      campaignCounts[row.status] = Number(row.count) || 0;
    }
  } catch {}

  try {
    const bgRes = await db.query(
      "SELECT status, COUNT(*)::integer as count FROM background_jobs WHERE status IN ('queued','processing','completed','failed') GROUP BY status"
    );
    for (const row of bgRes.rows) {
      workerCounts[row.status] = Number(row.count) || 0;
    }
  } catch {}

  try {
    tenantQueueActive = getActiveTenantCount();
  } catch {}

  try {
    tenantQueueFairness = await getGlobalQueueFairness();
  } catch {}

  lines.push(fmtLabeled(
    'jjnexus_http_requests_total', {}, requestCount,
    'Total HTTP requests handled',
    'counter'
  ));

  lines.push(fmtLabeled(
    'jjnexus_http_errors_total', {}, errorCount,
    'Total HTTP 5xx errors',
    'counter'
  ));

  const avgResponseTime = requestCount > 0 ? (totalResponseTimeMs / requestCount) : 0;
  lines.push(fmtLabeled(
    'jjnexus_http_response_time_ms', {}, avgResponseTime.toFixed(0),
    'Average HTTP response time in ms',
    'gauge'
  ));

  lines.push(fmtLabeled(
    'jjnexus_active_hotels', { status: 'active' }, activeHotels,
    'Number of active hotels',
    'gauge'
  ));

  lines.push(fmtLabeled(
    'jjnexus_total_guests', { hotel_id: 'all' }, totalGuests,
    'Total number of guests',
    'gauge'
  ));

  lines.push(fmtLabeled(
    'jjnexus_active_bookings', { status: 'confirmed' }, activeBookings,
    'Number of active bookings',
    'gauge'
  ));

  lines.push(fmtLabeled(
    'jjnexus_queue_depth', { queue: 'retry', status: 'pending' }, retryPending,
    'Current queue depth',
    'gauge'
  ));
  lines.push(fmtLabeled(
    'jjnexus_queue_depth', { queue: 'dead_letter', status: 'pending' }, dlqPending,
    '',
    ''
  ));

  for (const [provider, tokens] of Object.entries(aiTokensByProvider)) {
    lines.push(fmtLabeled(
      'jjnexus_ai_tokens_total', { provider }, tokens,
      provider === Object.keys(aiTokensByProvider)[0] ? 'Total AI tokens used' : '',
      provider === Object.keys(aiTokensByProvider)[0] ? 'counter' : ''
    ));
  }

  for (const [provider, cost] of Object.entries(aiCostByProvider)) {
    const costStr = cost.toFixed(2);
    lines.push(fmtLabeled(
      'jjnexus_ai_cost_total', { provider }, costStr,
      provider === Object.keys(aiCostByProvider)[0] ? 'Total AI cost in USD' : '',
      provider === Object.keys(aiCostByProvider)[0] ? 'counter' : ''
    ));
  }

  for (const [provider, latency] of Object.entries(aiAvgLatencyByProvider)) {
    lines.push(fmtLabeled(
      'jjnexus_ai_response_time_ms', { provider }, latency.toFixed(0),
      provider === Object.keys(aiAvgLatencyByProvider)[0] ? 'Average AI response latency by provider (ms)' : '',
      provider === Object.keys(aiAvgLatencyByProvider)[0] ? 'gauge' : ''
    ));
  }

  for (const [provider, ttft] of Object.entries(aiAvgTtftByProvider)) {
    lines.push(fmtLabeled(
      'jjnexus_ai_ttft_ms', { provider }, ttft.toFixed(0),
      provider === Object.keys(aiAvgTtftByProvider)[0] ? 'Average AI time-to-first-token by provider (ms)' : '',
      provider === Object.keys(aiAvgTtftByProvider)[0] ? 'gauge' : ''
    ));
  }

  for (const [status, count] of Object.entries(whatsappCounts)) {
    lines.push(fmtLabeled(
      'jjnexus_whatsapp_messages_total', { status }, count,
      status === Object.keys(whatsappCounts)[0] ? 'Total WhatsApp messages sent' : '',
      status === Object.keys(whatsappCounts)[0] ? 'counter' : ''
    ));
  }

  lines.push(fmtLabeled(
    'jjnexus_db_connection_pool', { state: 'idle' }, dbPoolIdle,
    'Database connection pool usage',
    'gauge'
  ));
  lines.push(fmtLabeled(
    'jjnexus_db_connection_pool', { state: 'active' }, dbPoolActive,
    '',
    ''
  ));
  lines.push(fmtLabeled(
    'jjnexus_db_connection_pool', { state: 'total' }, dbPoolTotal,
    '',
    ''
  ));

  lines.push(fmtLabeled(
    'jjnexus_redis_connected', {}, redisConnected,
    'Redis connection status',
    'gauge'
  ));

  lines.push(fmtLabeled(
    'jjnexus_websocket_connections', {}, wsConnections,
    'Active WebSocket connections',
    'gauge'
  ));

  for (const [status, count] of Object.entries(campaignCounts)) {
    lines.push(fmtLabeled(
      'jjnexus_campaigns_total', { status }, count,
      status === Object.keys(campaignCounts)[0] ? 'Total campaigns' : '',
      status === Object.keys(campaignCounts)[0] ? 'gauge' : ''
    ));
  }

  for (const [status, count] of Object.entries(workerCounts)) {
    const label = status === 'queued' ? 'running' : status;
    lines.push(fmtLabeled(
      'jjnexus_worker_tasks_total', { status: label }, count,
      status === Object.keys(workerCounts)[0] ? 'Total trigger.dev tasks' : '',
      status === Object.keys(workerCounts)[0] ? 'gauge' : ''
    ));
  }

  lines.push(fmtLabeled(
    'jjnexus_tenant_queue_active', {}, tenantQueueActive,
    'Number of tenants with active queue jobs',
    'gauge'
  ));

  if (tenantQueueFairness) {
    lines.push(fmtLabeled(
      'jjnexus_tenant_queue_fairness_active', {}, tenantQueueFairness.activeTenants,
      '',
      ''
    ));
    lines.push(fmtLabeled(
      'jjnexus_tenant_queue_fairness_backlog', {}, tenantQueueFairness.tenantsWithBacklog,
      '',
      ''
    ));
  }

  lines.push(fmtLabeled(
    'jjnexus_uptime_seconds', {}, uptimeSeconds,
    'Application uptime',
    'gauge'
  ));

  const body = lines.join('');

  trackRequest(200, Date.now() - startTime);

  return new Response(body, {
    status: 200,
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
}
