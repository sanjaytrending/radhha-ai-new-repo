import { NextResponse } from 'next/server';
import { db } from '@/lib/db/client';
import { getRedisClient, isRedisAvailable, getRedisReconnectCount } from '@/lib/redis/client';
import { Client } from 'pg';

export async function GET() {
  const healthStatus: Record<string, any> = {
    status: 'UP',
    timestamp: new Date().toISOString(),
    components: {
      db: { status: 'DOWN', pool: db.getPoolStats() },
      pgbouncer: { status: 'DOWN', error: null, pools: [], stats: [] },
      redis: { status: 'DOWN', latency_ms: -1, reconnect_count: getRedisReconnectCount() },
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
  const dbUrl = process.env.DATABASE_URL;
  let pgbouncerConnStr = 'postgresql://postgres:password@localhost:6433/pgbouncer';
  if (dbUrl) {
    try {
      const url = new URL(dbUrl);
      url.port = '6433';
      url.pathname = '/pgbouncer';
      url.search = '';
      pgbouncerConnStr = url.toString();
    } catch (e) {}
  }

  const bouncerClient = new Client({ connectionString: pgbouncerConnStr });
  try {
    await bouncerClient.connect();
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
    bouncerClient.end().catch(() => {});
  }

  // 3. Verify Redis Client Latency
  try {
    const redisClient = getRedisClient();
    if (redisClient && isRedisAvailable()) {
      const startRedis = Date.now();
      const ping = await redisClient.ping();
      if (ping === 'PONG') {
        healthStatus.components.redis.status = 'UP';
        healthStatus.components.redis.latency_ms = Date.now() - startRedis;
      } else {
        hasError = true;
      }
    } else {
      hasError = true;
    }
  } catch (err: any) {
    hasError = true;
    healthStatus.components.redis.error = err.message || String(err);
  }

  // 4. Verify WebSocket Server Uptime and Connected Client Counts
  let socketUrl = process.env.NEXT_PUBLIC_SOCKET_SERVER_URL || 'http://localhost:4000';
  socketUrl = socketUrl.replace(/^ws/, 'http');
  try {
    const wsRes = await fetch(`${socketUrl}/health`, { signal: AbortSignal.timeout(3000) });
    if (wsRes.ok) {
      const wsData = await wsRes.json();
      healthStatus.components.websocket.status = 'UP';
      healthStatus.components.websocket.connected_clients = wsData.clientsCount ?? 0;
      healthStatus.components.websocket.active_rooms = wsData.roomsCount ?? 0;
      healthStatus.components.websocket.uptime = wsData.uptime;
    } else {
      hasError = true;
    }
  } catch (err: any) {
    hasError = true;
    healthStatus.components.websocket.error = err.message || String(err);
  }

  // Main HTTP Status Code logic
  if (hasError) {
    healthStatus.status = 'DOWN';
    return NextResponse.json(healthStatus, { status: 500 });
  }

  return NextResponse.json(healthStatus, { status: 200 });
}
