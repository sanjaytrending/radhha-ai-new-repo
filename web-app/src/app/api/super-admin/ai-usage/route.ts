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
      costByProviderRes,
      topHotelsRes,
      topModelsRes,
      dailyUsageRes,
    ] = await Promise.all([
      db.query(`
        SELECT
          COUNT(*)::bigint AS total_requests,
          COALESCE(SUM(prompt_tokens), 0)::bigint AS prompt_tokens,
          COALESCE(SUM(completion_tokens), 0)::bigint AS completion_tokens,
          COALESCE(AVG(response_time_ms), 0)::float AS avg_latency_ms,
          COUNT(*) FILTER (WHERE status = 'failed')::bigint AS failure_count,
          0::bigint AS retry_count,
          COALESCE(SUM(fallback_count), 0)::bigint AS fallback_count
        FROM ai_token_logs
      `),
      db.query(`
        SELECT
          COALESCE(provider, 'unknown') AS provider,
          COUNT(*)::bigint AS requests,
          COALESCE(SUM(COALESCE(cost, 0)), 0)::float AS total_cost
        FROM ai_token_logs
        GROUP BY provider
        ORDER BY total_cost DESC
      `),
      db.query(`
        SELECT
          hotel_id,
          COUNT(*)::bigint AS requests,
          COALESCE(SUM(prompt_tokens + completion_tokens), 0)::bigint AS tokens,
          COALESCE(SUM(COALESCE(cost, 0)), 0)::float AS cost
        FROM ai_token_logs
        GROUP BY hotel_id
        ORDER BY requests DESC
        LIMIT 10
      `),
      db.query(`
        SELECT
          COALESCE(model_name, 'unknown') AS model,
          COUNT(*)::bigint AS requests,
          COALESCE(SUM(prompt_tokens + completion_tokens), 0)::bigint AS tokens,
          COALESCE(AVG(response_time_ms), 0)::float AS avg_latency_ms
        FROM ai_token_logs
        GROUP BY model_name
        ORDER BY requests DESC
        LIMIT 5
      `),
      db.query(`
        SELECT
          DATE(created_at) AS day,
          COUNT(*)::bigint AS requests,
          COALESCE(SUM(prompt_tokens + completion_tokens), 0)::bigint AS tokens,
          COALESCE(SUM(COALESCE(cost, 0)), 0)::float AS cost
        FROM ai_token_logs
        WHERE created_at >= CURRENT_DATE - INTERVAL '30 days'
        GROUP BY DATE(created_at)
        ORDER BY day
      `),
    ]);

    const totals = totalsRes.rows[0] || {
      total_requests: 0, prompt_tokens: 0, completion_tokens: 0,
      avg_latency_ms: 0, failure_count: 0, retry_count: 0, fallback_count: 0,
    };

    return NextResponse.json({
      success: true,
      data: {
        totals: {
          totalRequests: parseInt(totals.total_requests, 10),
          promptTokens: parseInt(totals.prompt_tokens, 10),
          completionTokens: parseInt(totals.completion_tokens, 10),
          avgLatencyMs: Math.round(parseFloat(totals.avg_latency_ms)),
          failureCount: parseInt(totals.failure_count, 10),
          retryCount: parseInt(totals.retry_count, 10),
          fallbackCount: parseInt(totals.fallback_count, 10),
        },
        costByProvider: costByProviderRes.rows.map((r: any) => ({
          provider: r.provider,
          requests: parseInt(r.requests, 10),
          totalCost: parseFloat(r.total_cost.toFixed(6)),
        })),
        topHotels: topHotelsRes.rows.map((r: any) => ({
          hotelId: r.hotel_id,
          requests: parseInt(r.requests, 10),
          tokens: parseInt(r.tokens, 10),
          cost: parseFloat(r.cost.toFixed(6)),
        })),
        topModels: topModelsRes.rows.map((r: any) => ({
          model: r.model,
          requests: parseInt(r.requests, 10),
          tokens: parseInt(r.tokens, 10),
          avgLatencyMs: Math.round(parseFloat(r.avg_latency_ms)),
        })),
        dailyUsage: dailyUsageRes.rows.map((r: any) => ({
          date: r.day,
          requests: parseInt(r.requests, 10),
          tokens: parseInt(r.tokens, 10),
          cost: parseFloat(r.cost.toFixed(6)),
        })),
      },
    });
  } catch (error: any) {
    console.error('[GET Super Admin AI Usage Error]:', error.message);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}

export const dynamic = 'force-dynamic';
