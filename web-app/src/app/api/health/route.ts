import { NextResponse } from 'next/server';
import { db } from '@/lib/db/client';
import { getRedisClient, isRedisAvailable, getRedisReconnectCount } from '@/lib/redis/client';
import { Client } from 'pg';
import { createClient } from '@supabase/supabase-js';

export async function GET() {
  const healthStatus: Record<string, any> = {
    status: 'UP',
    timestamp: new Date().toISOString(),
    components: {
      db: { 
        status: 'DOWN', 
        pool: db.getPoolStats()
      },
      pgbouncer: { status: 'DOWN', error: null, pools: [], stats: [] },
      redis: { 
        status: 'DOWN', 
        latency_ms: -1, 
        reconnect_count: getRedisReconnectCount()
      },
      websocket: { status: 'DOWN', connected_clients: 0, active_rooms: 0 }
    }
  };

  let hasError = false;

  // 1. Verify Database Pool & Query Latency
  const startDb = Date.now();
  try {
    const dbResult = await db.query('SELECT 1 as alive');
    if (dbResult.rows && dbResult.rows[0]?.alive === 1) {
      healthStatus.components.db.status = 'UP';
      healthStatus.components.db.latency_ms = Date.now() - startDb;
    } else {
      hasError = true;
    }
  } catch (err: any) {
    hasError = true;
    healthStatus.components.db.error = err.message || String(err);
  }

  // 2. Query PgBouncer Admin Stats (port 6433)
  const isVercel = process.env.VERCEL === '1';
  const dbUrl = process.env.DATABASE_URL;
  let pgbouncerConnStr = 'postgresql://postgres:password@localhost:6433/pgbouncer';
  if (dbUrl) {
    try {
      const url = new URL(dbUrl);
      url.port = '6433';
      url.pathname = '/pgbouncer';
      url.search = '';
      pgbouncerConnStr = url.toString();
    } catch {}
  }

  if (isVercel || pgbouncerConnStr.includes('localhost')) {
    healthStatus.components.pgbouncer = { status: 'BYPASSED', details: 'Local PgBouncer skipped on serverless' };
  } else {
    const bouncerClient = new Client({
      connectionString: pgbouncerConnStr,
      connectionTimeoutMillis: 2000,
      query_timeout: 2000,
    });
    try {
      await Promise.race([
        bouncerClient.connect(),
        new Promise((_, reject) => setTimeout(() => reject(new Error('PgBouncer connect timed out')), 2500)),
      ]);
      const showPools = await bouncerClient.query('SHOW POOLS');
      const showStats = await bouncerClient.query('SHOW STATS');

      healthStatus.components.pgbouncer.status = 'UP';
      healthStatus.components.pgbouncer.pools = showPools.rows.map(row => ({
        database: row.database,
        cl_active: row.cl_active,
        cl_waiting: row.cl_waiting,
        sv_active: row.sv_active,
        sv_idle: row.sv_idle,
      }));
      healthStatus.components.pgbouncer.stats = showStats.rows.map(row => ({
        database: row.database,
        total_query_count: row.total_query_count,
        total_query_time: row.total_query_time,
      }));
      await bouncerClient.end();
    } catch (err: any) {
      // DO NOT fail the main health check if PgBouncer is not running/used locally (falls back to direct PG)
      healthStatus.components.pgbouncer.status = 'DOWN';
      healthStatus.components.pgbouncer.error = err.message || String(err);
      bouncerClient.end().catch(() => { });
    }
  }

  // 3. Verify Redis Client Latency
  try {
    const redisUrl = process.env.REDIS_URL;
    // Skip Redis check on Vercel serverless when URL points to localhost
    if (!redisUrl || (isVercel && (redisUrl.includes('localhost') || redisUrl.includes('127.0.0.1')))) {
      healthStatus.components.redis.status = 'BYPASSED';
      if (isVercel && redisUrl?.includes('localhost')) {
        healthStatus.components.redis.details = 'localhost Redis skipped on serverless — use Upstash or managed Redis';
      }
    } else {
      const redisClient = getRedisClient();
      if (redisClient && isRedisAvailable()) {
        const startRedis = Date.now();
        const ping = await redisClient.ping();
        if (ping === 'PONG') {
          healthStatus.components.redis.status = 'UP';
          healthStatus.components.redis.latency_ms = Date.now() - startRedis;
        } else {
          healthStatus.components.redis.status = 'DOWN';
        }
      } else {
        healthStatus.components.redis.status = 'DOWN';
      }
    }
  } catch (err: any) {
    healthStatus.components.redis.status = 'DOWN';
    healthStatus.components.redis.error = err.message || String(err);
  }

  // 4. Verify WebSocket Server Uptime and Connected Client Counts
  let socketUrl = process.env.RELAY_SOCKET_SERVER_URL || process.env.NEXT_PUBLIC_SOCKET_SERVER_URL || 'http://localhost:4000';
  socketUrl = socketUrl.replace(/^ws/, 'http');

  if (!process.env.RELAY_SOCKET_SERVER_URL && (isVercel || socketUrl.includes('localhost'))) {
    healthStatus.components.websocket = { status: 'BYPASSED', details: 'Relay socket unconfigured / localhost skipped on serverless' };
  } else {
    try {
      const wsRes = await fetch(`${socketUrl}/health`, { signal: AbortSignal.timeout(3000) });
      if (wsRes.ok) {
        const wsData = await wsRes.json();
        healthStatus.components.websocket.status = 'UP';
        healthStatus.components.websocket.connected_clients = wsData.clientsCount ?? 0;
        healthStatus.components.websocket.active_rooms = wsData.roomsCount ?? 0;
        healthStatus.components.websocket.uptime = wsData.uptime;
      } else {
        healthStatus.components.websocket.status = 'DEGRADED';
      }
    } catch (err: any) {
      healthStatus.components.websocket.status = 'DOWN';
      healthStatus.components.websocket.error = err.message || String(err);
    }
  }

  // 5. Verify Background Scheduler & Queue Processing
  try {
    const tasksRes = await db.query('SELECT task_id, last_run_at, next_run_at FROM scheduled_tasks');
    const jobsRes = await db.query(`
      SELECT 
        COUNT(*) FILTER (WHERE status = 'queued')::integer as queued,
        COUNT(*) FILTER (WHERE status = 'processing')::integer as processing,
        COUNT(*) FILTER (WHERE status = 'failed')::integer as failed
      FROM background_jobs
    `);
    
    const fiveMinutesAgo = Date.now() - 5 * 60 * 1000;
    const isStale = tasksRes.rows.some((task: any) => {
      if (!task.last_run_at) return true;
      return new Date(task.last_run_at).getTime() < fiveMinutesAgo;
    });

    const schedulerStatus = (tasksRes.rows.length > 0 && isStale) ? 'DEGRADED' : 'UP';
    if (schedulerStatus === 'DEGRADED') {
      hasError = true;
    }

    healthStatus.components.background_scheduler = {
      status: schedulerStatus,
      tasks: tasksRes.rows.map(row => ({
        task_id: row.task_id,
        last_run_at: row.last_run_at,
        next_run_at: row.next_run_at
      }))
    };

    healthStatus.components.queue_processing = {
      status: 'UP',
      queued_jobs: jobsRes.rows[0]?.queued ?? 0,
      processing_jobs: jobsRes.rows[0]?.processing ?? 0,
      failed_jobs: jobsRes.rows[0]?.failed ?? 0
    };
  } catch (err: any) {
    // Background scheduler is optional — don't fail main health check
    healthStatus.components.background_scheduler = { status: 'DOWN', error: err.message };
    healthStatus.components.queue_processing = { status: 'DOWN', error: err.message };
  }

  // 6. Verify Configured AI Providers
  // Only probe keys that look valid — skip empty/placeholder keys to avoid false DEGRADED
  healthStatus.components.ai_providers = {};
  const openaiKey = process.env.OPENAI_API_KEY;
  if (openaiKey && openaiKey.startsWith('sk-') && openaiKey.length > 20) {
    try {
      const res = await fetch('https://api.openai.com/v1/models', {
        headers: { Authorization: `Bearer ${openaiKey}` },
        signal: AbortSignal.timeout(2000)
      });
      healthStatus.components.ai_providers.openai = res.ok ? 'UP' : 'DEGRADED';
    } catch (err) {
      healthStatus.components.ai_providers.openai = 'DOWN';
    }
  }
  if (process.env.GEMINI_API_KEY) {
    try {
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${process.env.GEMINI_API_KEY}`, {
        signal: AbortSignal.timeout(2000)
      });
      healthStatus.components.ai_providers.gemini = res.ok ? 'UP' : 'DEGRADED';
    } catch (err) {
      healthStatus.components.ai_providers.gemini = 'DOWN';
    }
  }
  const openrouterKey = process.env.OPENROUTER_API_KEY;
  if (openrouterKey && openrouterKey.startsWith('sk-or-') && openrouterKey.length > 20) {
    try {
      const res = await fetch('https://openrouter.ai/api/v1/models', {
        headers: { Authorization: `Bearer ${openrouterKey}` },
        signal: AbortSignal.timeout(2000)
      });
      healthStatus.components.ai_providers.openrouter = res.ok ? 'UP' : 'DEGRADED';
    } catch (err) {
      healthStatus.components.ai_providers.openrouter = 'DOWN';
    }
  }
  if (process.env.GROQ_API_KEY) {
    healthStatus.components.ai_providers.groq = 'CONFIGURED';
  }

  // 6b. Surface the AI gateway circuit-breaker state (in-memory, per-process).
  // Shows which providers the fallback queue is currently skipping.
  try {
    const { getProviderHealthSnapshot } = await import('@/lib/ai/gateway');
    const snapshot = getProviderHealthSnapshot();
    healthStatus.components.ai_gateway_circuit = snapshot.length > 0
      ? snapshot.reduce((acc: Record<string, string>, p) => {
          acc[p.provider] = p.isHealthy ? p.state.toUpperCase() : 'TRIPPED';
          return acc;
        }, {})
      : { status: 'NO_CALLS_YET' };
  } catch (err: any) {
    healthStatus.components.ai_gateway_circuit = { status: 'UNKNOWN', error: err?.message };
  }

  // 7. Verify Supabase Storage Connectivity
  // Use direct createClient to avoid client.ts fallback logic interfering with health checks
  const supabaseUrl = process.env.SUPABASE_URL;
  const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const hasValidSupabaseUrl = supabaseUrl && supabaseUrl.startsWith('https://') && !supabaseUrl.includes('mock') && !supabaseUrl.includes('placeholder') && !supabaseUrl.includes('real-supabase');
  const hasValidSupabaseKey = supabaseServiceKey && !supabaseServiceKey.includes('placeholder') && supabaseServiceKey.length > 20;

  if (!hasValidSupabaseUrl || !hasValidSupabaseKey) {
    healthStatus.components.supabase = { status: 'BYPASSED', details: 'SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY not configured' };
  } else {
    try {
      const directClient = createClient(supabaseUrl!, supabaseServiceKey!, {
        auth: { persistSession: false, autoRefreshToken: false }
      });
      const { data, error } = await directClient.storage.listBuckets();
      if (!error) {
        healthStatus.components.supabase = { status: 'UP', buckets: Array.isArray(data) ? data.length : 0 };
      } else {
        healthStatus.components.supabase = { status: 'DOWN', error: error.message };
      }
    } catch (err: any) {
      healthStatus.components.supabase = { status: 'DOWN', error: err.message || String(err) };
    }
  }

  // 8. Knowledge Pipeline Status
  try {
    const { getPipelineStatus } = await import('@/lib/rag/services/cleanup');
    healthStatus.components.knowledge_pipeline = await getPipelineStatus();
  } catch (err: any) {
    healthStatus.components.knowledge_pipeline = { status: 'UNKNOWN', error: err.message };
  }

  // 9. Trigger.dev Status
  const triggerKey = process.env.TRIGGER_SECRET_KEY;
  healthStatus.components.trigger_dev = {
    status: triggerKey && triggerKey.length > 10 ? 'CONFIGURED' : 'BYPASSED',
    mode: triggerKey && triggerKey.length > 10 ? 'background_worker' : 'direct_execution',
  };

  // Main HTTP Status Code logic — only core services (DB) affect overall status
  if (healthStatus.components.db.status === 'DOWN') {
    healthStatus.status = 'DOWN';
    return NextResponse.json(healthStatus, { status: 500 });
  }

  if (hasError) {
    healthStatus.status = 'DEGRADED';
    return NextResponse.json(healthStatus, { status: 200 });
  }

  return NextResponse.json(healthStatus, { status: 200 });
}
