import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { db } from '@/lib/db/client';

const MANAGER_ROLES = ['Manager', 'Hotel Admin', 'Super Admin'];

export async function GET(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !session.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { hotel_id: sessionHotelId, role: userRole } = session.user as any;
    if (!MANAGER_ROLES.includes(userRole)) {
      return NextResponse.json({ error: 'Forbidden: Manager access required.' }, { status: 403 });
    }

    const { searchParams } = new URL(req.url);
    const range = searchParams.get('range') || '30d';
    const hotelId = sessionHotelId;

    // Resolve date boundary based on the range parameter
    let dateLimit = new Date();
    if (range === 'today') {
      dateLimit.setHours(0, 0, 0, 0);
    } else if (range === '7d') {
      dateLimit.setDate(dateLimit.getDate() - 7);
    } else if (range === '90d') {
      dateLimit.setDate(dateLimit.getDate() - 90);
    } else {
      // Default: 30d
      dateLimit.setDate(dateLimit.getDate() - 30);
    }
    const dateLimitStr = dateLimit.toISOString();

    // 1. Total Queries count
    const totalQueriesRes = await db.tenantQuery(
      hotelId,
      `SELECT COUNT(DISTINCT conversation_id) as count 
       FROM messages m
       JOIN conversations c ON m.conversation_id = c.id
       WHERE c.hotel_id = $1 AND m.timestamp >= $2 AND m.sender_type = 'guest'`,
      [hotelId, dateLimitStr]
    );
    const totalQueries = parseInt(totalQueriesRes.rows[0]?.count || '0');

    // 2. Resolved by AI count
    const resolvedRes = await db.tenantQuery(
      hotelId,
      `SELECT COUNT(DISTINCT c.id) as count 
       FROM conversations c
       JOIN messages m ON m.conversation_id = c.id
       WHERE c.hotel_id = $1
         AND c.created_at >= $2
         AND c.responder_mode = 'ai'
         AND c.status NOT IN ('waiting_for_staff', 'human_handling')
         AND NOT EXISTS (
           SELECT 1 FROM messages m2 WHERE m2.conversation_id = c.id AND m2.sender_type = 'staff'
         )`,
      [hotelId, dateLimitStr]
    );
    const resolvedByAI = parseInt(resolvedRes.rows[0]?.count || '0');

    // 3. Escalated to Human count
    const escalatedRes = await db.tenantQuery(
      hotelId,
      `SELECT COUNT(DISTINCT c.id) as count 
       FROM conversations c
       WHERE c.hotel_id = $1
         AND c.created_at >= $2
         AND (
           c.status IN ('waiting_for_staff', 'human_handling', 'waiting_for_guest')
           OR EXISTS (
             SELECT 1 FROM messages m WHERE m.conversation_id = c.id AND m.sender_type = 'staff'
           )
         )`,
      [hotelId, dateLimitStr]
    );
    const escalatedToHuman = parseInt(escalatedRes.rows[0]?.count || '0');

    // 4. Avg. Resolution Time (in seconds)
    const resolutionTimeRes = await db.tenantQuery(
      hotelId,
      `WITH conv_times AS (
         SELECT 
           c.id,
           MIN(m.timestamp) as first_guest_time,
           MAX(m2.timestamp) as last_time
         FROM conversations c
         JOIN messages m ON m.conversation_id = c.id AND m.sender_type = 'guest'
         JOIN messages m2 ON m2.conversation_id = c.id
         WHERE c.hotel_id = $1
           AND c.created_at >= $2
           AND c.status IN ('resolved', 'closed')
         GROUP BY c.id
       )
       SELECT COALESCE(AVG(EXTRACT(EPOCH FROM (last_time - first_guest_time))), 0) as avg_res_time
       FROM conv_times`,
      [hotelId, dateLimitStr]
    );
    const avgResolutionTimeSeconds = Math.round(parseFloat(resolutionTimeRes.rows[0]?.avg_res_time || '0'));

    // 5. Intent Category Breakdown
    const intentRes = await db.tenantQuery(
      hotelId,
      `SELECT COALESCE(m.meta->>'intent', 'general') as intent, COUNT(*) as count
       FROM messages m
       JOIN conversations c ON m.conversation_id = c.id
       WHERE c.hotel_id = $1
         AND m.sender_type = 'guest'
         AND m.timestamp >= $2
       GROUP BY intent
       ORDER BY count DESC`,
      [hotelId, dateLimitStr]
    );
    const intentBreakdown = intentRes.rows.map((r: any) => ({
      intent: r.intent,
      count: parseInt(r.count)
    }));

    // 6. Trend line of Queries and Resolution Rate (day-by-day)
    const trendRes = await db.tenantQuery(
      hotelId,
      `WITH daily_queries AS (
         SELECT 
           DATE_TRUNC('day', m.timestamp)::date as day,
           COUNT(DISTINCT m.conversation_id) as total_queries
         FROM messages m
         JOIN conversations c ON m.conversation_id = c.id
         WHERE c.hotel_id = $1 AND m.timestamp >= $2 AND m.sender_type = 'guest'
         GROUP BY day
       ),
       daily_resolved AS (
         SELECT 
           DATE_TRUNC('day', c.created_at)::date as day,
           COUNT(DISTINCT c.id) as resolved_queries
         FROM conversations c
         WHERE c.hotel_id = $1
           AND c.created_at >= $2
           AND c.status NOT IN ('waiting_for_staff', 'human_handling')
           AND NOT EXISTS (
             SELECT 1 FROM messages m2 WHERE m2.conversation_id = c.id AND m2.sender_type = 'staff'
           )
         GROUP BY day
       )
       SELECT 
         dq.day::text as date,
         dq.total_queries::integer as total_queries,
         COALESCE(dr.resolved_queries, 0)::integer as resolved_queries
       FROM daily_queries dq
       LEFT JOIN daily_resolved dr ON dq.day = dr.day
       ORDER BY dq.day ASC`,
      [hotelId, dateLimitStr]
    );
    const trends = trendRes.rows.map((r: any) => {
      const resolutionRate = r.total_queries > 0 ? Math.round((r.resolved_queries / r.total_queries) * 100) : 0;
      return {
        date: r.date,
        total_queries: r.total_queries,
        resolved_queries: r.resolved_queries,
        resolution_rate: resolutionRate
      };
    });

    // 7. Top Unresolved Topics list
    const unresolvedRes = await db.tenantQuery(
      hotelId,
      `WITH intent_stats AS (
         SELECT 
           COALESCE(m.meta->>'intent', 'general') as intent,
           COUNT(DISTINCT c.id) as total_threads,
           COUNT(DISTINCT CASE WHEN c.status IN ('waiting_for_staff', 'human_handling', 'waiting_for_guest') OR EXISTS (SELECT 1 FROM messages m2 WHERE m2.conversation_id = c.id AND m2.sender_type = 'staff') THEN c.id END) as escalated_threads
         FROM conversations c
         JOIN messages m ON m.conversation_id = c.id
         WHERE c.hotel_id = $1 AND c.created_at >= $2 AND m.sender_type = 'guest'
         GROUP BY intent
       )
       SELECT 
         intent, 
         total_threads::integer as total_threads, 
         escalated_threads::integer as escalated_threads,
         CASE WHEN total_threads > 0 THEN ROUND((escalated_threads::float / total_threads::float) * 100) ELSE 0 END as escalation_rate
       FROM intent_stats
       ORDER BY escalation_rate DESC, total_threads DESC
       LIMIT 5`,
      [hotelId, dateLimitStr]
    );
    const topUnresolved = unresolvedRes.rows;

    // AI Resolution Rate percentage
    const aiResolutionRate = totalQueries > 0 ? Math.round((resolvedByAI / totalQueries) * 100) : 0;

    return NextResponse.json({
      success: true,
      range,
      stats: {
        totalQueries,
        resolvedByAI,
        escalatedToHuman,
        avgResolutionTimeSeconds,
        aiResolutionRate
      },
      intentBreakdown,
      trends,
      topUnresolved
    });

  } catch (error: any) {
    console.error('[GET Insights Analytics Error]:', error);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}
