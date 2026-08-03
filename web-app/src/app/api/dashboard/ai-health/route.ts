import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { db } from '@/lib/db/client';
import { getProviderHealthSnapshot } from '@/lib/ai/gateway';

export async function GET() {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !session.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { hotel_id: hotelId } = session.user as any;

    // 1. Fetch Active Provider and Priority from Model Config / settings
    const hotelRes = await db.tenantQuery(hotelId, `
      SELECT name, model_config, settings
      FROM hotels
      WHERE id = $1
    `, [hotelId]);

    if (hotelRes.rowCount === 0) {
      return NextResponse.json({ error: 'Hotel not found' }, { status: 404 });
    }

    const hotel = hotelRes.rows[0];
    const activeProvider = hotel.model_config?.provider || 'groq';
    const providerPriority = hotel.settings?.provider_priority || ['groq', 'gemini', 'openai', 'grok'];

    // 2. Fetch daily performance metrics from ai_token_logs
    const metricsRes = await db.tenantQuery(hotelId, `
      SELECT 
        COUNT(*)::integer as total_requests,
        COALESCE(SUM(prompt_tokens + completion_tokens), 0)::integer as total_tokens,
        COALESCE(SUM(cost), 0)::float as total_cost,
        COALESCE(AVG(response_time_ms), 0)::integer as avg_response_time,
        COALESCE(SUM(fallback_count), 0)::integer as total_fallback_count,
        COUNT(CASE WHEN status = 'failed' THEN 1 END)::integer as failed_requests,
        MAX(CASE WHEN status = 'success' THEN created_at END) as last_success,
        MAX(CASE WHEN status = 'failed' THEN created_at END) as last_failure
      FROM ai_token_logs
      WHERE hotel_id = $1 AND created_at >= NOW() - INTERVAL '24 hours'
    `, [hotelId]);

    const metrics = metricsRes.rows[0] || {
      total_requests: 0,
      total_tokens: 0,
      total_cost: 0,
      avg_response_time: 0,
      total_fallback_count: 0,
      failed_requests: 0,
      last_success: null,
      last_failure: null,
    };

    const errorRate = metrics.total_requests > 0
      ? Number(((metrics.failed_requests / metrics.total_requests) * 100).toFixed(2))
      : 0;

    console.log('[AI Status Backend]', {
      provider: activeProvider,
      connected: true,
      lastError: metrics.last_failure,
      latency: metrics.avg_response_time,
      dailyRequests: metrics.total_requests
    });

    return NextResponse.json({
      success: true,
      data: {
        activeProvider,
        providerPriority,
        responseTime: metrics.avg_response_time,
        lastSuccess: metrics.last_success,
        lastFailure: metrics.last_failure,
        dailyRequests: metrics.total_requests,
        dailyTokens: metrics.total_tokens,
        dailyCost: Number(metrics.total_cost.toFixed(6)),
        errorRate,
        fallbackCount: metrics.total_fallback_count,
        // Live in-memory circuit-breaker state per provider (from the gateway
        // fallback queue). Empty until the process has made at least one call.
        circuitBreaker: getProviderHealthSnapshot(),
      }
    });

  } catch (error: any) {
    console.error('[GET AI Health Metrics Error]:', error);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}
