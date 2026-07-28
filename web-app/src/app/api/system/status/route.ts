import { NextResponse } from 'next/server';
import { db } from '@/lib/db/client';
import { getRedisClient } from '@/lib/redis/client';
import { isInvalidSecret } from '@/lib/config/validate-env';

export async function GET() {
  const startTime = Date.now();
  const statusReport: Record<string, any> = {
    timestamp: new Date().toISOString(),
    environment: process.env.VERCEL_ENV || process.env.NODE_ENV || 'development',
    region: process.env.VERCEL_REGION || 'local',
    deploymentId: process.env.VERCEL_DEPLOYMENT_ID || 'local-dev',
    gitSha: process.env.VERCEL_GIT_COMMIT_SHA || 'unknown',
    version: process.env.npm_package_version || '1.0.0',
    components: {},
    overall: 'degraded',
  };

  let isHealthy = true;

  // 1. Database Check
  const dbStart = Date.now();
  try {
    if (process.env.DATABASE_URL) {
      await db.query('SELECT 1 as health');
      statusReport.components.database = {
        status: 'healthy',
        latencyMs: Date.now() - dbStart,
      };
    } else {
      statusReport.components.database = { status: 'unconfigured', error: 'DATABASE_URL not set' };
      isHealthy = false;
    }
  } catch (err: any) {
    statusReport.components.database = {
      status: 'unhealthy',
      latencyMs: Date.now() - dbStart,
      error: err.message,
    };
    isHealthy = false;
  }

  // 2. Redis Check
  const redisStart = Date.now();
  try {
    const redis = await getRedisClient();
    if (redis && redis.status === 'ready') {
      await redis.ping();
      statusReport.components.redis = {
        status: 'healthy',
        latencyMs: Date.now() - redisStart,
      };
    } else {
      statusReport.components.redis = { status: 'disabled', note: 'Redis client not in ready state' };
    }
  } catch (err: any) {
    statusReport.components.redis = {
      status: 'unhealthy',
      latencyMs: Date.now() - redisStart,
      error: err.message,
    };
    // Redis error is degraded, not fatal
  }

  // 3. WebSocket Relay Server Check
  const socketServerUrl = process.env.RELAY_SOCKET_SERVER_URL || process.env.NEXT_PUBLIC_SOCKET_SERVER_URL;
  if (socketServerUrl) {
    const socketStart = Date.now();
    try {
      const res = await fetch(`${socketServerUrl}/health`, { signal: AbortSignal.timeout(3000) });
      if (res.ok) {
        statusReport.components.websocket = {
          status: 'healthy',
          url: socketServerUrl,
          latencyMs: Date.now() - socketStart,
        };
      } else {
        statusReport.components.websocket = {
          status: 'unhealthy',
          url: socketServerUrl,
          httpStatus: res.status,
        };
      }
    } catch (err: any) {
      statusReport.components.websocket = {
        status: 'unhealthy',
        url: socketServerUrl,
        error: err.message,
      };
    }
  } else {
    statusReport.components.websocket = { status: 'unconfigured', note: 'SOCKET_SERVER_URL not set' };
  }

  // 4. Supabase Storage Check
  const supabaseConfigured = !isInvalidSecret(process.env.SUPABASE_URL) && !isInvalidSecret(process.env.SUPABASE_SERVICE_ROLE_KEY);
  statusReport.components.supabase = {
    status: supabaseConfigured ? 'configured' : 'unconfigured',
    provider: process.env.STORAGE_PROVIDER || 'local',
  };

  // 5. AI Providers Availability Check
  const aiProviders = {
    gemini: !isInvalidSecret(process.env.GEMINI_API_KEY),
    openai: !isInvalidSecret(process.env.OPENAI_API_KEY),
    groq: !isInvalidSecret(process.env.GROQ_API_KEY),
    xai: !isInvalidSecret(process.env.XAI_API_KEY),
    openrouter: !isInvalidSecret(process.env.OPENROUTER_API_KEY),
  };

  const configuredCount = Object.values(aiProviders).filter(Boolean).length;
  statusReport.components.ai_providers = {
    status: configuredCount > 0 ? 'configured' : 'unconfigured',
    activeCount: configuredCount,
    providers: aiProviders,
    mockFallbackAllowed: process.env.AI_ALLOW_MOCK_FALLBACK === 'true',
  };

  if (configuredCount === 0) {
    isHealthy = false;
  }

  statusReport.overall = isHealthy ? 'healthy' : 'degraded';
  statusReport.totalDiagnosticsTimeMs = Date.now() - startTime;

  return NextResponse.json(statusReport, { status: isHealthy ? 200 : 503 });
}
