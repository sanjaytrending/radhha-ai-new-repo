import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { db } from '@/lib/db/client';

export async function GET() {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const hotelId = (session.user as any).hotel_id;

    // Fetch today's aggregated AI usage
    const usageRes = await db.tenantQuery(hotelId, `
      SELECT
        COALESCE(SUM(prompt_tokens + completion_tokens), 0)::bigint AS total_tokens,
        COALESCE(SUM(cost), 0)::float AS total_cost_usd,
        COUNT(*)::integer AS total_requests,
        COALESCE(AVG(response_time_ms), 0)::integer AS avg_response_time_ms,
        COUNT(CASE WHEN status = 'failed' THEN 1 END)::integer AS failed_requests,
        COALESCE(SUM(fallback_count), 0)::integer AS total_fallbacks,
        MAX(CASE WHEN status = 'success' THEN created_at END) AS last_success_at
      FROM ai_token_logs
      WHERE hotel_id = $1
        AND created_at >= CURRENT_DATE
    `, [hotelId]);

    const usage = usageRes.rows[0] || {
      total_tokens: 0,
      total_cost_usd: 0,
      total_requests: 0,
      avg_response_time_ms: 0,
      failed_requests: 0,
      total_fallbacks: 0,
      last_success_at: null
    };

    // Fetch active provider info
    const hotelRes = await db.tenantQuery(hotelId, `
      SELECT model_config, settings
      FROM hotels WHERE id = $1
    `, [hotelId]);

    const modelConfig = hotelRes.rows[0]?.model_config || { provider: 'groq', model: 'llama-3.3-70b-versatile' };
    const settings = hotelRes.rows[0]?.settings || {};
    const providerPriority = settings.provider_priority || ['groq', 'gemini', 'openai', 'grok'];

    // Format cost in INR (approximate: 1 USD = 83 INR)
    const costInr = Number((usage.total_cost_usd * 83).toFixed(2));

    return NextResponse.json({
      success: true,
      data: {
        provider: modelConfig.provider || 'groq',
        model: modelConfig.model || 'llama-3.3-70b-versatile',
        provider_priority: providerPriority,
        daily_tokens: Number(usage.total_tokens),
        daily_cost_usd: Number(usage.total_cost_usd.toFixed(6)),
        daily_cost_inr: costInr,
        daily_requests: usage.total_requests,
        avg_response_time_ms: usage.avg_response_time_ms,
        failed_requests: usage.failed_requests,
        total_fallbacks: usage.total_fallbacks,
        last_success_at: usage.last_success_at
      }
    });
  } catch (error: any) {
    console.error('[GET AI Usage Error]:', error);
    return NextResponse.json({ success: false, error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}
