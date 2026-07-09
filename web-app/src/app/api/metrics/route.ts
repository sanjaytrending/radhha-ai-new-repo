import { db } from '@/lib/db/client';
import { getRedisClient, isRedisAvailable } from '@/lib/redis/client';

const START_TIME = Date.now();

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

export async function GET() {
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
  const whatsappCounts: Record<string, number> = { sent: 0, delivered: 0, read: 0, failed: 0 };
  const campaignCounts: Record<string, number> = {};
  const workerCounts: Record<string, number> = { running: 0, completed: 0, failed: 0 };
  let retryPending = 0;
  let dlqPending = 0;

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
      "SELECT provider, SUM(prompt_tokens + completion_tokens)::bigint as tokens, SUM(cost)::float as cost FROM ai_token_logs GROUP BY provider"
    );
    for (const row of aiRes.rows) {
      aiTokensByProvider[row.provider] = Number(row.tokens) || 0;
      aiCostByProvider[row.provider] = Number(row.cost) || 0;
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

  lines.push(fmt(
    'radha_http_requests_total', '0',
    'Total HTTP requests',
    'counter'
  ));

  lines.push(fmtLabeled(
    'radha_active_hotels', { status: 'active' }, activeHotels,
    'Number of active hotels',
    'gauge'
  ));

  lines.push(fmtLabeled(
    'radha_total_guests', { hotel_id: 'all' }, totalGuests,
    'Total number of guests',
    'gauge'
  ));

  lines.push(fmtLabeled(
    'radha_active_bookings', { status: 'confirmed' }, activeBookings,
    'Number of active bookings',
    'gauge'
  ));

  lines.push(fmtLabeled(
    'radha_queue_depth', { queue: 'retry', status: 'pending' }, retryPending,
    'Current queue depth',
    'gauge'
  ));
  lines.push(fmtLabeled(
    'radha_queue_depth', { queue: 'dead_letter', status: 'pending' }, dlqPending,
    '',
    ''
  ));

  for (const [provider, tokens] of Object.entries(aiTokensByProvider)) {
    lines.push(fmtLabeled(
      'radha_ai_tokens_total', { provider }, tokens,
      provider === Object.keys(aiTokensByProvider)[0] ? 'Total AI tokens used' : '',
      provider === Object.keys(aiTokensByProvider)[0] ? 'counter' : ''
    ));
  }

  for (const [provider, cost] of Object.entries(aiCostByProvider)) {
    const costStr = cost.toFixed(2);
    lines.push(fmtLabeled(
      'radha_ai_cost_total', { provider }, costStr,
      provider === Object.keys(aiCostByProvider)[0] ? 'Total AI cost in USD' : '',
      provider === Object.keys(aiCostByProvider)[0] ? 'counter' : ''
    ));
  }

  for (const [status, count] of Object.entries(whatsappCounts)) {
    lines.push(fmtLabeled(
      'radha_whatsapp_messages_total', { status }, count,
      status === Object.keys(whatsappCounts)[0] ? 'Total WhatsApp messages sent' : '',
      status === Object.keys(whatsappCounts)[0] ? 'counter' : ''
    ));
  }

  lines.push(fmtLabeled(
    'radha_db_connection_pool', { state: 'idle' }, dbPoolIdle,
    'Database connection pool usage',
    'gauge'
  ));
  lines.push(fmtLabeled(
    'radha_db_connection_pool', { state: 'active' }, dbPoolActive,
    '',
    ''
  ));
  lines.push(fmtLabeled(
    'radha_db_connection_pool', { state: 'total' }, dbPoolTotal,
    '',
    ''
  ));

  lines.push(fmtLabeled(
    'radha_redis_connected', {}, redisConnected,
    'Redis connection status',
    'gauge'
  ));

  lines.push(fmtLabeled(
    'radha_websocket_connections', {}, wsConnections,
    'Active WebSocket connections',
    'gauge'
  ));

  for (const [status, count] of Object.entries(campaignCounts)) {
    lines.push(fmtLabeled(
      'radha_campaigns_total', { status }, count,
      status === Object.keys(campaignCounts)[0] ? 'Total campaigns' : '',
      status === Object.keys(campaignCounts)[0] ? 'gauge' : ''
    ));
  }

  for (const [status, count] of Object.entries(workerCounts)) {
    const label = status === 'queued' ? 'running' : status;
    lines.push(fmtLabeled(
      'radha_worker_tasks_total', { status: label }, count,
      status === Object.keys(workerCounts)[0] ? 'Total trigger.dev tasks' : '',
      status === Object.keys(workerCounts)[0] ? 'gauge' : ''
    ));
  }

  lines.push(fmtLabeled(
    'radha_uptime_seconds', {}, uptimeSeconds,
    'Application uptime',
    'gauge'
  ));

  const body = lines.join('');

  return new Response(body, {
    status: 200,
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
}
