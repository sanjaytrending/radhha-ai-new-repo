import { NextResponse } from 'next/server';
import { db } from '@/lib/db/client';
import { getRedisClient, getRedisReconnectCount } from '@/lib/redis/client';
import { supabase } from '@/lib/supabase/client';
import nodemailer from 'nodemailer';
import net from 'net';
import { Client } from 'pg';

function pingClamAV(host: string, port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = net.createConnection({ host, port });
    socket.setTimeout(2000);

    socket.on('connect', () => {
      socket.write('PING\n');
    });

    socket.on('data', (data) => {
      const reply = data.toString().trim();
      resolve(reply === 'PONG');
      socket.destroy();
    });

    socket.on('error', () => {
      resolve(false);
      socket.destroy();
    });

    socket.on('timeout', () => {
      resolve(false);
      socket.destroy();
    });
  });
}

function pingTcpPort(host: string, port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = net.createConnection({ host, port });
    socket.setTimeout(2000);

    socket.on('connect', () => {
      resolve(true);
      socket.destroy();
    });

    socket.on('error', () => {
      resolve(false);
      socket.destroy();
    });

    socket.on('timeout', () => {
      resolve(false);
      socket.destroy();
    });
  });
}

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const hotelId = searchParams.get('hotel_id');

    if (!hotelId) {
      return NextResponse.json({ error: 'hotel_id is required' }, { status: 400 });
    }

    // 1. Database Ping & Latency
    const startDb = Date.now();
    await db.query('SELECT 1');
    const dbLatency = Date.now() - startDb;

    // 2. Database connection pool stats
    const dbPoolStats = db.getPoolStats();

    // 3. Query PgBouncer Admin console (Port 6433)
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

    let pgbouncerStats: any = { status: 'offline', pools: [], stats: [] };
    const bouncerClient = new Client({ connectionString: pgbouncerConnStr });
    try {
      await bouncerClient.connect();
      const showPools = await bouncerClient.query('SHOW POOLS');
      const showStats = await bouncerClient.query('SHOW STATS');
      pgbouncerStats = {
        status: 'online',
        pools: showPools.rows.map(row => ({
          database: row.database,
          cl_active: row.cl_active,
          cl_waiting: row.cl_waiting,
          sv_active: row.sv_active,
          sv_idle: row.sv_idle,
        })),
        stats: showStats.rows.map(row => ({
          database: row.database,
          total_query_count: row.total_query_count,
          total_query_time: row.total_query_time,
        }))
      };
      await bouncerClient.end();
    } catch (err: any) {
      pgbouncerStats.status = 'error';
      pgbouncerStats.error = err.message || String(err);
      bouncerClient.end().catch(() => {});
    }

    // 4. Query Background Jobs Queue
    const jobsQuery = `
      SELECT status, COUNT(*) as count 
      FROM background_jobs 
      WHERE hotel_id = $1
      GROUP BY status
    `;
    const jobsRes = await db.query(jobsQuery, [hotelId]);
    
    const jobsStats = { queued: 0, processing: 0, completed: 0, failed: 0 };
    jobsRes.rows.forEach((row: any) => {
      if (row.status in jobsStats) {
        jobsStats[row.status as keyof typeof jobsStats] = parseInt(row.count);
      }
    });

    // 5. ClamAV check
    const clamHost = process.env.CLAMAV_HOST || 'localhost';
    const clamPort = parseInt(process.env.CLAMAV_PORT || '3310');
    let clamOnline = false;
    if (process.env.CLAMAV_HOST) {
      clamOnline = await pingClamAV(clamHost, clamPort);
    }

    // 6. Redis Check & Telemetry
    let redisStatus = 'offline';
    let redisLatency = -1;
    if (process.env.REDIS_URL) {
      try {
        const client = getRedisClient();
        if (client) {
          const startRedis = Date.now();
          const pingRes = await client.ping();
          if (pingRes === 'PONG') {
            redisStatus = 'online';
            redisLatency = Date.now() - startRedis;
          }
        }
      } catch (err) {
        redisStatus = 'error';
      }
    } else {
      redisStatus = 'unconfigured';
    }

    // 7. Supabase Connection Check
    let supabaseStatus = 'offline';
    try {
      const { error } = await supabase.storage.listBuckets();
      if (!error) {
        supabaseStatus = 'online';
      } else {
        supabaseStatus = `error: ${error.message}`;
      }
    } catch (err: any) {
      supabaseStatus = `error: ${err.message}`;
    }

    // 8. WebSocket Connection Check (via TCP ping & fetch HTTP health check)
    const socketUrl = process.env.NEXT_PUBLIC_SOCKET_SERVER_URL || 'http://localhost:4000';
    let socketHost = 'localhost';
    let socketPort = 4000;
    try {
      const parsed = new URL(socketUrl);
      socketHost = parsed.hostname;
      socketPort = parsed.port ? parseInt(parsed.port) : (parsed.protocol === 'https:' ? 443 : 80);
    } catch (e) {}
    const socketOnline = await pingTcpPort(socketHost, socketPort);

    let socketClientsCount = 0;
    let socketRoomsCount = 0;
    let socketUptime = 0;
    if (socketOnline) {
      const wsHttpUrl = socketUrl.replace(/^ws/, 'http');
      try {
        const wsRes = await fetch(`${wsHttpUrl}/health`, { signal: AbortSignal.timeout(2000) });
        if (wsRes.ok) {
          const wsData = await wsRes.json();
          socketClientsCount = wsData.clientsCount ?? 0;
          socketRoomsCount = wsData.roomsCount ?? 0;
          socketUptime = wsData.uptime ?? 0;
        }
      } catch (e) {}
    }

    // 9. Email Provider Check
    let emailStatus = 'unknown';
    const emailProvider = (process.env.EMAIL_PROVIDER || 'resend').toLowerCase();
    if (process.env.EMAIL_DEV_MODE === 'true' && process.env.NODE_ENV !== 'production') {
      emailStatus = 'development_mode';
    } else if (emailProvider === 'resend') {
      const apiKey = process.env.RESEND_API_KEY;
      emailStatus = apiKey && !apiKey.includes('re_123456789') ? 'configured' : 'degraded';
    } else if (emailProvider === 'smtp') {
      const host = process.env.SMTP_HOST;
      const port = parseInt(process.env.SMTP_PORT || '587');
      const user = process.env.SMTP_USER;
      const pass = process.env.SMTP_PASSWORD;
      if (!host || !user || !pass) {
        emailStatus = 'misconfigured';
      } else {
        try {
          const transporter = nodemailer.createTransport({
            host,
            port,
            secure: port === 465,
            auth: { user, pass },
          });
          await transporter.verify();
          emailStatus = 'online';
        } catch (e) {
          emailStatus = 'offline';
        }
      }
    }

    return NextResponse.json({
      success: true,
      health: {
        database: {
          status: 'healthy',
          latency_ms: dbLatency,
          pool: dbPoolStats,
          pgbouncer: pgbouncerStats
        },
        redis: {
          status: redisStatus,
          latency_ms: redisLatency,
          reconnect_count: getRedisReconnectCount()
        },
        supabase: {
          status: supabaseStatus,
        },
        clamav: {
          status: clamOnline ? 'online' : 'offline',
          host: clamHost,
          port: clamPort,
        },
        websocket: {
          status: socketOnline ? 'online' : 'offline',
          host: socketHost,
          port: socketPort,
          connected_clients: socketClientsCount,
          active_rooms: socketRoomsCount,
          uptime_seconds: socketUptime
        },
        email: {
          status: emailStatus,
          provider: emailProvider,
        },
        background_queue: {
          status: jobsStats.failed > 5 ? 'degraded' : 'healthy',
          ...jobsStats,
        },
        timestamp: new Date().toISOString(),
      },
    });

  } catch (error: any) {
    console.error('[GET Health Stats Error]:', error);
    return NextResponse.json(
      { error: error.message || 'Internal Server Error' },
      { status: 500 }
    );
  }
}
