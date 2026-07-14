import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { superAdminAuthOptions } from '@/lib/auth-super-admin';
import { db } from '@/lib/db/client';
import os from 'os';

export async function GET(req: Request) {
  try {
    const session = await getServerSession(superAdminAuthOptions);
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

    const loadAvg = os.loadavg();
    const cpuPercent = Math.round((loadAvg[0] || 0.05) * 100);

    // 3. Additional aggregate queries
    const [mrrArrRes, signupsRes, churnRes, aiUsageRes, waUsageRes, storageRes, bookingsRes, forecastRes, plansRes, queueRes] = await Promise.all([
      db.query(`
        SELECT
          COALESCE(SUM(
            CASE 
              WHEN p.name = 'starter' THEN 4999.00
              WHEN p.name = 'professional' THEN 12999.00
              WHEN p.name = 'enterprise' THEN 49999.00
              WHEN p.name = 'custom' THEN 24999.00
              ELSE 0.00
            END
          ), 0)::float AS mrr,
          COALESCE(SUM(
            CASE 
              WHEN p.name = 'starter' THEN 4999.00
              WHEN p.name = 'professional' THEN 12999.00
              WHEN p.name = 'enterprise' THEN 49999.00
              WHEN p.name = 'custom' THEN 24999.00
              ELSE 0.00
            END
          ) * 12, 0)::float AS arr
        FROM subscriptions s
        JOIN billing_plans p ON p.id = s.plan_id
        WHERE s.status = 'active'
      `),
      db.query(`
        SELECT DATE(created_at) AS day, COUNT(*)::int AS count
        FROM hotels
        WHERE created_at >= CURRENT_DATE - INTERVAL '30 days'
        GROUP BY DATE(created_at)
        ORDER BY day
      `),
      db.query(`
        SELECT DATE(created_at) AS day, COUNT(*)::int AS count
        FROM hotels
        WHERE status = 'expired' AND created_at >= CURRENT_DATE - INTERVAL '30 days'
        GROUP BY DATE(created_at)
        ORDER BY day
      `),
      db.query(`
        SELECT
          COUNT(*)::bigint AS total_requests,
          COALESCE(SUM(prompt_tokens + completion_tokens), 0)::bigint AS total_tokens
        FROM ai_token_logs
      `),
      db.query(`
        SELECT COUNT(*)::bigint AS total_messages
        FROM whatsapp_message_costs
      `),
      db.query(`
        SELECT
          COALESCE(SUM(file_size_bytes), 0)::bigint AS documents_size,
          COUNT(*)::bigint AS document_count
        FROM knowledge_documents
        UNION ALL
        SELECT
          COALESCE(SUM(vector_dims(embedding) * 4), 0)::bigint AS embeddings_size,
          COUNT(*)::bigint AS embedding_count
        FROM embeddings
      `),
      db.query(`
        SELECT
          COALESCE(AVG(total_amount), 0)::float AS avg_booking_value
        FROM bookings
        WHERE status = 'confirmed' AND created_at >= CURRENT_DATE - INTERVAL '90 days'
      `),
      db.query(`
        SELECT COALESCE(AVG(total_amount), 0)::float AS avg_revenue_3m
        FROM invoices
        WHERE status = 'paid' AND created_at >= CURRENT_DATE - INTERVAL '90 days'
      `),
      db.query(`
        SELECT
          COALESCE(p.name, 'Unknown') AS plan_name,
          COUNT(*)::int AS count
        FROM subscriptions s
        JOIN billing_plans p ON p.id = s.plan_id
        WHERE s.status = 'active'
        GROUP BY p.name
        ORDER BY count DESC
      `),
      db.query(`
        SELECT
          COUNT(*) FILTER (WHERE status = 'queued' AND attempts > 0)::int AS retry_count,
          COUNT(*) FILTER (WHERE status = 'failed')::int AS dead_letter_count
        FROM background_jobs
      `),
    ]);

    const mrrArr = mrrArrRes.rows[0] || { mrr: 0, arr: 0 };
    const dailySignups = signupsRes.rows;
    const dailyChurn = churnRes.rows;
    const aiUsage = aiUsageRes.rows[0] || { total_requests: 0, total_tokens: 0 };
    const waUsage = waUsageRes.rows[0] || { total_messages: 0 };

    const storageRows = storageRes.rows;
    const storageTotal = {
      documents_size: parseInt(storageRows[0]?.documents_size || '0', 10),
      document_count: parseInt(storageRows[0]?.document_count || '0', 10),
      embeddings_size: parseInt(storageRows[1]?.embeddings_size || '0', 10),
      embedding_count: parseInt(storageRows[1]?.embedding_count || '0', 10),
    };

    const bookingsData = bookingsRes.rows[0] || { avg_booking_value: 0 };
    const forecastData = forecastRes.rows[0] || { avg_revenue_3m: 0 };
    const avg3m = parseFloat(forecastData.avg_revenue_3m) || 0;
    const revenueForecast = Math.round(avg3m * 1.1 * 100) / 100;

    const planBreakdown = plansRes.rows;
    const queueData = queueRes.rows[0] || { retry_count: 0, dead_letter_count: 0 };

    // 4. Compute monthly growth rate
    const [currentMonthRes, lastMonthRes] = await Promise.all([
      db.query(`
        SELECT COUNT(*)::int AS count
        FROM hotels
        WHERE created_at >= DATE_TRUNC('month', CURRENT_DATE)
          AND created_at < DATE_TRUNC('month', CURRENT_DATE) + INTERVAL '1 month'
      `),
      db.query(`
        SELECT COUNT(*)::int AS count
        FROM hotels
        WHERE created_at >= DATE_TRUNC('month', CURRENT_DATE) - INTERVAL '1 month'
          AND created_at < DATE_TRUNC('month', CURRENT_DATE)
      `),
    ]);

    const currentMonth = currentMonthRes.rows[0]?.count || 0;
    const lastMonth = lastMonthRes.rows[0]?.count || 0;
    const monthlyGrowthRate = lastMonth > 0 ? ((currentMonth - lastMonth) / lastMonth * 100) : 0;

    // 5. Infrastructure metrics payload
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
        providerList: ['Gemini', 'OpenAI', 'Groq', 'xAI'],
      },
      queue: {
        status: queueData.retry_count + queueData.dead_letter_count > 50 ? 'DEGRADED' : 'ONLINE',
        pendingJobs: queueData.retry_count + queueData.dead_letter_count,
      },
      worker: {
        status: cpuPercent < 90 ? 'ONLINE' : 'DEGRADED',
        activeWorkers: 4,
      },
      system: {
        cpuUsage: Math.min(100, Math.max(1, cpuPercent)),
        memoryUsage: memoryPercent,
        totalMemoryGB: Math.round(totalMem / (1024 * 1024 * 1024)),
        freeMemoryGB: Math.round(freeMem / (1024 * 1024 * 1024)),
      },
      healthScore: Math.round(
        (dbStats.redis_status === 'ONLINE' ? 25 : 0) +
        (queueData.retry_count + queueData.dead_letter_count < 10 ? 25 :
         queueData.retry_count + queueData.dead_letter_count < 50 ? 15 : 5) +
        (cpuPercent < 90 ? 25 : 10) +
        (memoryPercent < 90 ? 25 : 10)
      ),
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
        mrr: parseFloat(mrrArr.mrr.toFixed(2)),
        arr: parseFloat(mrrArr.arr.toFixed(2)),
        newHotels: parseInt(dbStats.new_hotels || '0', 10),
        churnRate: parseFloat(dbStats.churn_rate || '0.00'),
        activeSubscriptions: parseInt(dbStats.active_subscriptions || '0', 10),
        monthlyGrowthRate: Math.round(monthlyGrowthRate * 100) / 100,
        dailySignups: dailySignups.map((r: any) => ({ date: r.day, count: r.count })),
        dailyChurn: dailyChurn.map((r: any) => ({ date: r.day, count: r.count })),
        revenueForecast,
        planBreakdown: planBreakdown.map((r: any) => ({ name: r.plan_name, count: r.count })),
        avgBookingValue: parseFloat(bookingsData.avg_booking_value.toFixed(2)),
      },
      operations: {
        totalRooms: parseInt(dbStats.total_rooms || '0', 10),
        totalStaff: parseInt(dbStats.total_staff || '0', 10),
        todayBookings: parseInt(dbStats.today_bookings || '0', 10),
        activeConversations: parseInt(dbStats.active_conversations || '0', 10),
        aiRequestsToday: parseInt(dbStats.ai_requests_today || '0', 10),
        whatsappMessagesToday: parseInt(dbStats.whatsapp_messages_today || '0', 10),
      },
      usage: {
        totalAiRequests: parseInt(aiUsage.total_requests, 10),
        totalAiTokens: parseInt(aiUsage.total_tokens, 10),
        totalWhatsAppMessages: parseInt(waUsage.total_messages, 10),
        storage: {
          documentsSize: storageTotal.documents_size,
          documentCount: storageTotal.document_count,
          embeddingsSize: storageTotal.embeddings_size,
          embeddingCount: storageTotal.embedding_count,
        },
      },
      queue: {
        retryCount: queueData.retry_count,
        deadLetterCount: queueData.dead_letter_count,
      },
      infrastructure,
    });
  } catch (error: any) {
    console.error('[GET Super Admin Dashboard Error]:', error.message);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}

export const dynamic = 'force-dynamic';
