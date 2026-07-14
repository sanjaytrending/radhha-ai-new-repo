import { db } from "@/lib/db/client";
import { logger } from "@/lib/logger";

export interface TenantQueueConfig {
  hotelId: string;
  maxConcurrent: number;
  rateLimitPerSecond: number;
  tier: "free" | "standard" | "premium" | "enterprise";
}

export interface TenantQueueMetrics {
  hotelId: string;
  activeJobs: number;
  queuedJobs: number;
  avgWaitTimeMs: number;
  throughputPerMinute: number;
  tier: string;
}

const TIER_LIMITS: Record<string, { maxConcurrent: number; rateLimitPerSecond: number }> = {
  free: { maxConcurrent: 2, rateLimitPerSecond: 1 },
  standard: { maxConcurrent: 5, rateLimitPerSecond: 5 },
  premium: { maxConcurrent: 10, rateLimitPerSecond: 20 },
  enterprise: { maxConcurrent: 25, rateLimitPerSecond: 50 },
};

const activeTenantJobs = new Map<string, Set<string>>();
const tenantRateCounters = new Map<string, { count: number; resetAt: number }>();

function getTenantTier(hotelId: string): TenantQueueConfig["tier"] {
  return "standard";
}

export function getTenantLimits(hotelId: string) {
  const tier = getTenantTier(hotelId);
  return TIER_LIMITS[tier] ?? TIER_LIMITS.standard;
}

export function canDispatchTenantJob(hotelId: string, jobId: string): boolean {
  const limits = getTenantLimits(hotelId);

  const active = activeTenantJobs.get(hotelId);
  if (active && active.size >= limits.maxConcurrent) {
    logger.warn({ type: "tenant_queue_concurrency_limit", hotel_id: hotelId, active: active.size, limit: limits.maxConcurrent }, `Tenant ${hotelId} at concurrency limit`);
    return false;
  }

  const now = Date.now();
  const counter = tenantRateCounters.get(hotelId);
  if (counter && now < counter.resetAt) {
    if (counter.count >= limits.rateLimitPerSecond) {
      logger.warn({ type: "tenant_queue_rate_limit", hotel_id: hotelId }, `Tenant ${hotelId} rate limited`);
      return false;
    }
    counter.count++;
  } else {
    tenantRateCounters.set(hotelId, { count: 1, resetAt: now + 1000 });
  }

  if (!active) {
    activeTenantJobs.set(hotelId, new Set());
  }
  activeTenantJobs.get(hotelId)!.add(jobId);

  return true;
}

export function releaseTenantJob(hotelId: string, jobId: string): void {
  const active = activeTenantJobs.get(hotelId);
  if (active) {
    active.delete(jobId);
    if (active.size === 0) {
      activeTenantJobs.delete(hotelId);
    }
  }
}

export function getActiveTenantCount(): number {
  return activeTenantJobs.size;
}

export async function getTenantQueueMetrics(hotelId: string): Promise<TenantQueueMetrics | null> {
  try {
    const res = await db.tenantQuery(
      hotelId,
      `SELECT
         COUNT(*) FILTER (WHERE status = 'processing') as active_jobs,
         COUNT(*) FILTER (WHERE status = 'pending') as queued_jobs,
         AVG(EXTRACT(EPOCH FROM (NOW() - created_at))) FILTER (WHERE status = 'pending') as avg_wait_seconds
       FROM retry_queue
       WHERE hotel_id = $1`,
      [hotelId],
      undefined,
      "system"
    );

    const row = res.rows[0];
    return {
      hotelId,
      activeJobs: Number(row?.active_jobs ?? 0),
      queuedJobs: Number(row?.queued_jobs ?? 0),
      avgWaitTimeMs: (Number(row?.avg_wait_seconds ?? 0) * 1000),
      throughputPerMinute: 0,
      tier: getTenantTier(hotelId),
    };
  } catch (err) {
    logger.error({ type: "tenant_queue_metrics_error", hotel_id: hotelId, error: String(err) }, "Failed to get tenant queue metrics");
    return null;
  }
}

export async function getGlobalQueueFairness(): Promise<{
  totalTenants: number;
  activeTenants: number;
  tenantsWithBacklog: number;
  tierDistribution: Record<string, number>;
}> {
  try {
    const res = await db.query(
      `SELECT hotel_id,
              COUNT(*) FILTER (WHERE status = 'pending') as queued,
              COUNT(*) FILTER (WHERE status = 'processing') as active
       FROM retry_queue
       GROUP BY hotel_id
       ORDER BY queued DESC`
    );

    const tenantsWithBacklog = res.rows.filter((r: any) => Number(r.queued) > 10).length;
    const tierCounts: Record<string, number> = { free: 0, standard: 0, premium: 0, enterprise: 0 };

    return {
      totalTenants: res.rows.length,
      activeTenants: res.rows.filter((r: any) => Number(r.active) > 0).length,
      tenantsWithBacklog,
      tierDistribution: tierCounts,
    };
  } catch {
    return { totalTenants: 0, activeTenants: 0, tenantsWithBacklog: 0, tierDistribution: {} };
  }
}

export const TENANT_QUEUE_METRICS_QUERY = `
  SELECT
    hotel_id,
    COUNT(*) FILTER (WHERE status = 'pending')::integer as queued,
    COUNT(*) FILTER (WHERE status = 'processing')::integer as processing,
    COUNT(*) FILTER (WHERE status = 'failed')::integer as failed,
    COUNT(*) FILTER (WHERE status = 'completed')::integer as completed,
    AVG(EXTRACT(EPOCH FROM (completed_at - created_at))) FILTER (WHERE status = 'completed')::float as avg_completion_seconds,
    MAX(EXTRACT(EPOCH FROM (NOW() - created_at))) FILTER (WHERE status = 'pending')::float as max_wait_seconds
  FROM retry_queue
  GROUP BY hotel_id
  ORDER BY queued DESC
`;
