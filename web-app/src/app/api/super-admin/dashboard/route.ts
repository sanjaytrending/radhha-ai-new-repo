import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { db } from '@/lib/db/client';
import os from 'os';

export async function GET(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !session.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { role } = session.user as any;
    if (role !== 'Super Admin') {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    // 1. Fetch statistics from DB using the bypassed SECURITY DEFINER helper
    const statsRes = await db.query('SELECT * FROM get_super_admin_dashboard_stats()');
    const dbStats = statsRes.rows[0] || {};

    // 2. Fetch live system/infrastructure resource metrics
    const totalMem = os.totalmem();
    const freeMem = os.freemem();
    const usedMem = totalMem - freeMem;
    const memoryPercent = Math.round((usedMem / totalMem) * 100);

    // Compute CPU Load Average
    const loadAvg = os.loadavg();
    const cpuPercent = Math.round((loadAvg[0] || 0.05) * 100);

    // Infrastructure metrics payload
    const infrastructure = {
      database: {
        status: 'ONLINE',
        version: dbStats.postgres_version || 'PostgreSQL',
        connections: dbStats.db_connections || 0,
        size: dbStats.db_size || 'N/A',
      },
      redis: {
        status: dbStats.redis_status || 'ONLINE',
        host: process.env.REDIS_URL ? 'Redis Cloud' : 'localhost',
      },
      websocket: {
        status: dbStats.websocket_status || 'ONLINE',
        port: 4000,
      },
      aiProviders: {
        status: 'ONLINE',
        providerList: ['Gemini', 'OpenAI', 'Grok'],
      },
      queue: {
        status: 'ONLINE',
        pendingJobs: 0,
      },
      system: {
        cpuUsage: Math.min(100, Math.max(1, cpuPercent)),
        memoryUsage: memoryPercent,
        totalMemoryGB: Math.round(totalMem / (1024 * 1024 * 1024)),
        freeMemoryGB: Math.round(freeMem / (1024 * 1024 * 1024)),
      }
    };

    return NextResponse.json({
      success: true,
      platform: {
        totalHotels: parseInt(dbStats.total_hotels || '0', 10),
        activeHotels: parseInt(dbStats.active_hotels || '0', 10),
        trialHotels: parseInt(dbStats.trial_hotels || '0', 10),
        suspendedHotels: parseInt(dbStats.suspended_hotels || '0', 10),
        expiredHotels: parseInt(dbStats.expired_hotels || '0', 10),
        archivedHotels: parseInt(dbStats.archived_hotels || '0', 10),
      },
      business: {
        mrr: parseFloat(dbStats.mrr || '0.00'),
        arr: parseFloat(dbStats.arr || '0.00'),
        newHotels: parseInt(dbStats.new_hotels || '0', 10),
        churnRate: parseFloat(dbStats.churn_rate || '0.00'),
        activeSubscriptions: parseInt(dbStats.active_subscriptions || '0', 10),
      },
      operations: {
        totalRooms: parseInt(dbStats.total_rooms || '0', 10),
        totalStaff: parseInt(dbStats.total_staff || '0', 10),
        todayBookings: parseInt(dbStats.today_bookings || '0', 10),
        activeConversations: parseInt(dbStats.active_conversations || '0', 10),
        aiRequestsToday: parseInt(dbStats.ai_requests_today || '0', 10),
        whatsappMessagesToday: parseInt(dbStats.whatsapp_messages_today || '0', 10),
      },
      infrastructure,
    });
  } catch (error: any) {
    console.error('[GET Super Admin Dashboard Error]:', error.message);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}

export const dynamic = 'force-dynamic';
