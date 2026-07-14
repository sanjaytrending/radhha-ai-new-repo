import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { superAdminAuthOptions } from '@/lib/auth-super-admin';
import { db } from '@/lib/db/client';

export async function GET() {
  try {
    const session = await getServerSession(superAdminAuthOptions);
    if (!session || !session.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { role } = session.user as any;
    if (role !== 'Super Admin') {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const [
      totalsRes,
      topEndpointsRes,
      topHotelsRes,
      rateLimitRes,
      dailyRes,
    ] = await Promise.all([
      db.query(`
        SELECT
          COUNT(*)::bigint AS total_requests,
          COALESCE(AVG(latency_ms), 0)::float AS avg_latency_ms,
          COUNT(*) FILTER (WHERE status_code >= 400)::bigint AS error_count,
          COUNT(*) FILTER (WHERE status_code >= 500)::bigint AS server_error_count
        FROM api_request_logs
      `),
      db.query(`
        SELECT
          endpoint,
          COUNT(*)::bigint AS requests,
          COALESCE(AVG(latency_ms), 0)::float AS avg_latency_ms,
          COUNT(*) FILTER (WHERE status_code >= 400)::bigint AS errors
        FROM api_request_logs
        GROUP BY endpoint
        ORDER BY requests DESC
        LIMIT 10
      `),
      db.query(`
        SELECT
          hotel_id,
          COUNT(*)::bigint AS requests,
          COUNT(*) FILTER (WHERE status_code >= 400)::bigint AS errors,
          COALESCE(AVG(latency_ms), 0)::float AS avg_latency_ms
        FROM api_request_logs
        GROUP BY hotel_id
        ORDER BY requests DESC
        LIMIT 10
      `),
      db.query(`
        SELECT COUNT(*)::bigint AS rate_limit_events
        FROM api_request_logs
        WHERE status_code = 429
      `),
      db.query(`
        SELECT
          DATE(created_at) AS day,
          COUNT(*)::bigint AS requests,
          COUNT(*) FILTER (WHERE status_code >= 400)::bigint AS errors,
          COALESCE(AVG(latency_ms), 0)::float AS avg_latency_ms
        FROM api_request_logs
        WHERE created_at >= CURRENT_DATE - INTERVAL '30 days'
        GROUP BY DATE(created_at)
        ORDER BY day
      `),
    ]);

    const totals = totalsRes.rows[0] || {
      total_requests: 0, avg_latency_ms: 0, error_count: 0, server_error_count: 0,
    };
    const rateLimit = rateLimitRes.rows[0]?.rate_limit_events || 0;

    return NextResponse.json({
      success: true,
      data: {
        totals: {
          totalRequests: parseInt(totals.total_requests, 10),
          avgLatencyMs: Math.round(parseFloat(totals.avg_latency_ms)),
          errorCount: parseInt(totals.error_count, 10),
          serverErrorCount: parseInt(totals.server_error_count, 10),
          rateLimitEvents: parseInt(rateLimit, 10),
        },
        topEndpoints: topEndpointsRes.rows.map((r: any) => ({
          endpoint: r.endpoint,
          requests: parseInt(r.requests, 10),
          avgLatencyMs: Math.round(parseFloat(r.avg_latency_ms)),
          errors: parseInt(r.errors, 10),
        })),
        topHotels: topHotelsRes.rows.map((r: any) => ({
          hotelId: r.hotel_id,
          requests: parseInt(r.requests, 10),
          errors: parseInt(r.errors, 10),
          avgLatencyMs: Math.round(parseFloat(r.avg_latency_ms)),
        })),
        dailyUsage: dailyRes.rows.map((r: any) => ({
          date: r.day,
          requests: parseInt(r.requests, 10),
          errors: parseInt(r.errors, 10),
          avgLatencyMs: Math.round(parseFloat(r.avg_latency_ms)),
        })),
      },
    });
  } catch (error: any) {
    console.error('[GET Super Admin API Usage Error]:', error.message);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}

export const dynamic = 'force-dynamic';
