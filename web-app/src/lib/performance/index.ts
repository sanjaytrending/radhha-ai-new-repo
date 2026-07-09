import { db } from '@/lib/db/client';
import { logger } from '@/lib/logger';

export interface LatencyResult<T> {
  result: T;
  durationMs: number;
}

export interface QueryLatencyResult {
  label: string;
  durationMs: number;
  query: string;
  plan: Record<string, any>[];
  rows: number;
}

export interface PoolStats {
  writer: { totalCount: number; idleCount: number; waitingCount: number };
  reader: { totalCount: number; idleCount: number; waitingCount: number };
}

export interface WorkerMetrics {
  retryQueuePending: number;
  retryQueueProcessing: number;
  deadLetterPending: number;
  deadLetterProcessing: number;
}

export interface QueueLatency {
  averageWaitSeconds: number;
}

export interface WebhookLatency {
  averageProcessingMs: number;
  eventsLastHour: number;
}

export interface MessageLatencyStats {
  averageDeliveryMs: number;
  totalMessages: number;
  queuedCount: number;
}

export async function measureLatency<T>(
  fn: () => Promise<T>,
  label: string
): Promise<LatencyResult<T>> {
  const start = performance.now();
  try {
    const result = await fn();
    const durationMs = performance.now() - start;
    logger.info(
      { type: 'latency_measurement', label, durationMs },
      `[Performance] ${label}: ${durationMs.toFixed(2)}ms`
    );
    return { result, durationMs };
  } catch (error) {
    const durationMs = performance.now() - start;
    logger.error(
      { type: 'latency_measurement', label, durationMs, error },
      `[Performance] ${label} failed after ${durationMs.toFixed(2)}ms`
    );
    throw error;
  }
}

export async function measureQueryLatency(
  hotelId: string,
  sql: string,
  params?: any[],
  label?: string
): Promise<QueryLatencyResult> {
  const explainQuery = `EXPLAIN (ANALYZE, BUFFERS) ${sql}`;
  const start = Date.now();
  const explainResult = await db.tenantQuery(hotelId, explainQuery, params);
  const durationMs = Date.now() - start;

  const dataResult = await db.tenantQuery(hotelId, sql, params);

  logger.info(
    { type: 'query_latency', label, durationMs, rows: dataResult.rowCount },
    `[Query Latency] ${label || sql.substring(0, 50)}: ${durationMs.toFixed(2)}ms`
  );

  return {
    label: label || sql.substring(0, 50),
    durationMs,
    query: sql.substring(0, 300),
    plan: explainResult.rows as Record<string, any>[],
    rows: dataResult.rowCount || 0,
  };
}

export async function getQueueLatency(): Promise<QueueLatency> {
  const result = await db.query(`
    SELECT COALESCE(
      AVG(EXTRACT(EPOCH FROM (COALESCE(last_attempt_at, CURRENT_TIMESTAMP) - created_at))),
      0
    )::double precision as avg_wait_seconds
    FROM retry_queue
    WHERE last_attempt_at IS NOT NULL
  `);
  return { averageWaitSeconds: result.rows[0]?.avg_wait_seconds || 0 };
}

export async function getWebhookLatency(): Promise<WebhookLatency> {
  const result = await db.query(`
    SELECT
      COUNT(*)::integer as events_last_hour,
      COALESCE(
        AVG(EXTRACT(EPOCH FROM (CURRENT_TIMESTAMP - timestamp)) * 1000),
        0
      )::double precision as avg_processing_ms
    FROM analytics_events
    WHERE timestamp >= CURRENT_TIMESTAMP - INTERVAL '1 hour'
  `);
  const row = result.rows[0];
  return {
    averageProcessingMs: row?.avg_processing_ms || 0,
    eventsLastHour: parseInt(row?.events_last_hour || '0', 10),
  };
}

export async function getAiLatency(
  hotelId: string,
  sinceMinutes: number = 60
): Promise<number> {
  const result = await db.tenantQuery(
    hotelId,
    `
    SELECT COALESCE(AVG(response_time_ms), 0)::double precision as avg_response_ms
    FROM ai_token_logs
    WHERE hotel_id = $1
      AND created_at >= CURRENT_TIMESTAMP - INTERVAL '1 minute' * $2
      AND status = 'success'
    `,
    [hotelId, sinceMinutes]
  );
  return result.rows[0]?.avg_response_ms || 0;
}

export async function getMessageLatency(
  hotelId: string,
  sinceMinutes: number = 60
): Promise<MessageLatencyStats> {
  const responseTimeRes = await db.tenantQuery(
    hotelId,
    `
    WITH ordered_messages AS (
      SELECT m.timestamp, m.sender_type, m.delivery_status,
        LAG(m.timestamp) OVER (
          PARTITION BY m.conversation_id ORDER BY m.timestamp
        ) as prev_ts,
        LAG(m.sender_type) OVER (
          PARTITION BY m.conversation_id ORDER BY m.timestamp
        ) as prev_sender
      FROM messages m
      JOIN conversations c ON m.conversation_id = c.id
      WHERE c.hotel_id = $1
        AND m.timestamp >= CURRENT_TIMESTAMP - INTERVAL '1 minute' * $2
    )
    SELECT
      COALESCE(
        AVG(EXTRACT(EPOCH FROM (timestamp - prev_ts)) * 1000),
        0
      )::double precision as avg_delivery_ms
    FROM ordered_messages
    WHERE sender_type IN ('ai', 'staff')
      AND prev_sender = 'guest'
    `,
    [hotelId, sinceMinutes]
  );

  const countRes = await db.tenantQuery(
    hotelId,
    `
    SELECT
      COUNT(*)::integer as total_messages,
      COUNT(*) FILTER (WHERE m.delivery_status = 'queued')::integer as queued_count
    FROM messages m
    JOIN conversations c ON m.conversation_id = c.id
    WHERE c.hotel_id = $1
      AND m.timestamp >= CURRENT_TIMESTAMP - INTERVAL '1 minute' * $2
    `,
    [hotelId, sinceMinutes]
  );

  return {
    averageDeliveryMs: responseTimeRes.rows[0]?.avg_delivery_ms || 0,
    totalMessages: parseInt(countRes.rows[0]?.total_messages || '0', 10),
    queuedCount: parseInt(countRes.rows[0]?.queued_count || '0', 10),
  };
}

export function getDbLatency(): PoolStats {
  return db.getPoolStats();
}

export async function getWorkerUtilization(): Promise<WorkerMetrics> {
  const retryResult = await db.query(`
    SELECT
      COUNT(*) FILTER (WHERE status = 'pending')::integer as pending,
      COUNT(*) FILTER (WHERE status = 'processing')::integer as processing
    FROM retry_queue
  `);

  const deadLetterResult = await db.query(`
    SELECT
      COUNT(*) FILTER (WHERE status = 'pending')::integer as pending,
      COUNT(*) FILTER (WHERE status = 'processing')::integer as processing
    FROM dead_letter_queue
  `);

  return {
    retryQueuePending: retryResult.rows[0]?.pending || 0,
    retryQueueProcessing: retryResult.rows[0]?.processing || 0,
    deadLetterPending: deadLetterResult.rows[0]?.pending || 0,
    deadLetterProcessing: deadLetterResult.rows[0]?.processing || 0,
  };
}
