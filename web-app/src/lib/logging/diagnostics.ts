import { logger } from '@/lib/logger';

export interface RequestDiagnostics {
  requestId: string;
  hotelId: string | null;
  userId: string | null;
  tenantId: string | null;
  startTime: number;
  executionTimeMs?: number;
  sqlTimeMs?: number;
  aiProvider?: string | null;
  socketRelayStatus?: 'sent' | 'skipped' | 'failed' | 'disabled';
  redisStatus?: 'hit' | 'miss' | 'disabled' | 'error';
  responseStatus?: number;
  deploymentId?: string;
  gitSha?: string;
  environment?: string;
  region?: string;
  vercelRequestId?: string;
}

/**
 * Creates a request diagnostics tracking context with deployment metadata.
 */
export function createRequestContext(
  req?: Request | { headers: Headers },
  initialContext?: Partial<RequestDiagnostics>
): RequestDiagnostics {
  let requestId = initialContext?.requestId;
  let vercelRequestId: string | undefined = undefined;

  if (req && 'headers' in req && typeof req.headers.get === 'function') {
    requestId = requestId || req.headers.get('x-request-id') || undefined;
    vercelRequestId = req.headers.get('x-vercel-id') || undefined;
  }

  if (!requestId) {
    requestId = typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID()
      : `req_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
  }

  return {
    requestId,
    hotelId: initialContext?.hotelId || null,
    userId: initialContext?.userId || null,
    tenantId: initialContext?.tenantId || null,
    startTime: Date.now(),
    executionTimeMs: 0,
    sqlTimeMs: 0,
    aiProvider: initialContext?.aiProvider || null,
    socketRelayStatus: initialContext?.socketRelayStatus || 'disabled',
    redisStatus: initialContext?.redisStatus || 'disabled',
    responseStatus: initialContext?.responseStatus || 200,
    deploymentId: process.env.VERCEL_DEPLOYMENT_ID || 'local-dev',
    gitSha: process.env.VERCEL_GIT_COMMIT_SHA || 'unknown',
    environment: process.env.VERCEL_ENV || process.env.NODE_ENV || 'development',
    region: process.env.VERCEL_REGION || 'local',
    vercelRequestId,
  };
}

/**
 * Logs structured request telemetry.
 */
export function logDiagnostics(
  context: RequestDiagnostics,
  action: string,
  extraDetails?: Record<string, any>
): void {
  const executionTimeMs = Date.now() - context.startTime;
  const payload = {
    type: 'request_diagnostics',
    action,
    requestId: context.requestId,
    hotelId: context.hotelId,
    userId: context.userId,
    tenantId: context.tenantId,
    executionTimeMs,
    sqlTimeMs: context.sqlTimeMs || 0,
    aiProvider: context.aiProvider || null,
    socketRelayStatus: context.socketRelayStatus || 'disabled',
    redisStatus: context.redisStatus || 'disabled',
    responseStatus: context.responseStatus || 200,
    deploymentId: context.deploymentId,
    gitSha: context.gitSha,
    environment: context.environment,
    region: context.region,
    vercelRequestId: context.vercelRequestId,
    ...extraDetails,
  };

  if (payload.responseStatus >= 500) {
    logger.error(payload, `[Diagnostics Error] ${action} failed with status ${payload.responseStatus}`);
  } else if (payload.responseStatus >= 400) {
    logger.warn(payload, `[Diagnostics Warning] ${action} completed with status ${payload.responseStatus}`);
  } else {
    logger.info(payload, `[Diagnostics] ${action} completed successfully in ${executionTimeMs}ms`);
  }
}
