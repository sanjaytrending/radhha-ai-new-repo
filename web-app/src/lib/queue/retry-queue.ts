import { db } from '@/lib/db/client';
import { getChildLogger } from '@/lib/logger';
import { enqueueDeadLetter } from '@/lib/queue/dead-letter-queue';

const logger = getChildLogger('retry-queue');

export interface RetryQueueItem {
  id: string;
  hotel_id: string | null;
  source: string;
  payload: any;
  priority: number;
  retry_count: number;
  max_retries: number;
  last_error: string | null;
  next_retry_at: string;
  status: 'pending' | 'processing' | 'completed' | 'failed' | 'dead';
  created_at: string;
  last_attempt_at: string | null;
  completed_at: string | null;
}

export interface RetryQueueStats {
  pending: number;
  processing: number;
  completed: number;
  failed: number;
  dead: number;
  total: number;
  by_priority: Record<number, number>;
}

export async function enqueueRetry(
  hotelId: string | null,
  source: string,
  payload: any,
  priority: number = 5,
  maxRetries: number = 5,
  delaySeconds: number = 10
): Promise<string> {
  const nextRetryAt = new Date(Date.now() + delaySeconds * 1000).toISOString();

  const query = `
    INSERT INTO retry_queue (hotel_id, source, payload, priority, max_retries, next_retry_at)
    VALUES ($1, $2, $3, $4, $5, $6)
    RETURNING id
  `;
  const params = [hotelId, source, JSON.stringify(payload), priority, maxRetries, nextRetryAt];

  if (hotelId) {
    const result = await db.tenantQuery(hotelId, query, params);
    logger.info({ id: result.rows[0].id, source, priority }, 'Retry item enqueued');
    return result.rows[0].id;
  }

  const result = await db.query(query, params);
  logger.info({ id: result.rows[0].id, source, priority }, 'Retry item enqueued (cross-tenant)');
  return result.rows[0].id;
}

export async function getRetryQueueItems(
  hotelId: string,
  status?: string,
  priority?: number
): Promise<RetryQueueItem[]> {
  let query = `
    SELECT id, hotel_id, source, payload, priority, retry_count, max_retries,
           last_error, next_retry_at, status, created_at, last_attempt_at, completed_at
    FROM retry_queue
    WHERE hotel_id = $1
  `;
  const params: any[] = [hotelId];

  if (status) {
    query += ` AND status = $2`;
    params.push(status);
  }

  if (priority !== undefined) {
    query += ` AND priority = $${params.length + 1}`;
    params.push(priority);
  }

  query += ` ORDER BY priority ASC, next_retry_at ASC`;

  const result = await db.tenantQuery(hotelId, query, params);
  return result.rows.map((row: any) => ({
    ...row,
    payload: typeof row.payload === 'string' ? JSON.parse(row.payload) : row.payload,
  }));
}

export async function getRetryQueueStats(hotelId: string): Promise<RetryQueueStats> {
  const query = `
    SELECT
      COUNT(*) FILTER (WHERE status = 'pending') AS pending,
      COUNT(*) FILTER (WHERE status = 'processing') AS processing,
      COUNT(*) FILTER (WHERE status = 'completed') AS completed,
      COUNT(*) FILTER (WHERE status = 'failed') AS failed,
      COUNT(*) FILTER (WHERE status = 'dead') AS dead,
      COUNT(*) AS total
    FROM retry_queue
    WHERE hotel_id = $1
  `;
  const result = await db.tenantQuery(hotelId, query, [hotelId]);
  const stats = result.rows[0] as RetryQueueStats;

  const priorityQuery = `
    SELECT priority, COUNT(*) AS count
    FROM retry_queue
    WHERE hotel_id = $1
    GROUP BY priority
    ORDER BY priority
  `;
  const priorityResult = await db.tenantQuery(hotelId, priorityQuery, [hotelId]);
  const byPriority: Record<number, number> = {};
  for (const row of priorityResult.rows) {
    byPriority[row.priority] = parseInt(row.count);
  }
  stats.by_priority = byPriority;

  return stats;
}

export interface ProcessRetryResult {
  processed: number;
  completed: number;
  failed: number;
  moved_to_dead: number;
}

async function processRetryItem(
  item: RetryQueueItem,
  client: any
): Promise<{ success: boolean; error?: string }> {
  try {
    if (item.hotel_id) {
      // Set hotel context for RLS
      await client.query("SELECT set_config('app.current_hotel_id', $1, true)", [item.hotel_id]);
    }

    // Generic processing — in production, route by item.source to specific handlers
    logger.info({ id: item.id, source: item.source }, 'Processing retry item');

    // Simulate processing attempt — replace with actual handler dispatch in production
    // For now, we mark as processed. Real handlers should be plugged in per source type.
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

export async function processRetryQueue(): Promise<ProcessRetryResult> {
  const client = await db.getClient();
  const result: ProcessRetryResult = { processed: 0, completed: 0, failed: 0, moved_to_dead: 0 };

  try {
    await client.query('BEGIN');

    // Bypass RLS for cross-tenant processing (requires table owner or appropriate privileges)
    try {
      await client.query("SET LOCAL row_security = off");
    } catch {
      logger.warn('Could not disable RLS for retry queue processing; results may be limited');
    }

    const fetchQuery = `
      SELECT * FROM retry_queue
      WHERE next_retry_at <= NOW() AND status = 'pending'
      ORDER BY priority ASC, next_retry_at ASC
      FOR UPDATE SKIP LOCKED
    `;
    const fetchRes = await client.query(fetchQuery);
    const items = fetchRes.rows as RetryQueueItem[];

    for (const item of items) {
      result.processed++;

      // Mark as processing
      await client.query(
        `UPDATE retry_queue SET status = 'processing', last_attempt_at = CURRENT_TIMESTAMP WHERE id = $1`,
        [item.id]
      );

      const { success, error } = await processRetryItem(item, client);

      if (success) {
        await client.query(
          `UPDATE retry_queue SET status = 'completed', completed_at = CURRENT_TIMESTAMP WHERE id = $1`,
          [item.id]
        );
        result.completed++;
        logger.info({ id: item.id }, 'Retry item completed');
      } else {
        const newRetryCount = item.retry_count + 1;

        if (newRetryCount >= item.max_retries) {
          // Move to dead letter queue
          await client.query(
            `UPDATE retry_queue SET status = 'dead', last_error = $1, last_attempt_at = CURRENT_TIMESTAMP WHERE id = $2`,
            [error, item.id]
          );

          if (item.hotel_id) {
            await client.query("SELECT set_config('app.current_hotel_id', $1, true)", [item.hotel_id]);
          }

          await enqueueDeadLetter(
            item.hotel_id,
            item.source,
            item.payload,
            error || 'Max retries exceeded',
            newRetryCount,
            item.max_retries
          );

          result.moved_to_dead++;
          logger.info({ id: item.id, retries: newRetryCount }, 'Retry item maxed out, moved to dead letter');
        } else {
          // Exponential backoff: 2^retry_count * 10 seconds
          const backoffSeconds = Math.pow(2, newRetryCount) * 10;
          const nextRetryAt = new Date(Date.now() + backoffSeconds * 1000).toISOString();

          await client.query(
            `UPDATE retry_queue SET status = 'pending', retry_count = $1, last_error = $2, next_retry_at = $3, last_attempt_at = CURRENT_TIMESTAMP WHERE id = $4`,
            [newRetryCount, error, nextRetryAt, item.id]
          );

          result.failed++;
          logger.info({ id: item.id, retries: newRetryCount, nextRetryAt }, 'Retry item failed, scheduled retry');
        }
      }
    }

    await client.query('COMMIT');
    logger.info(result, 'Retry queue processing cycle complete');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    logger.error({ err }, 'Retry queue processing failed');
    throw err;
  } finally {
    client.release();
  }
}
