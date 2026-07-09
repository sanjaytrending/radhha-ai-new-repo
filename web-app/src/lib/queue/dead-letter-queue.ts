import { db } from '@/lib/db/client';
import { getChildLogger } from '@/lib/logger';

const logger = getChildLogger('dead-letter-queue');

export interface DeadLetterItem {
  id: string;
  hotel_id: string | null;
  source: string;
  payload: any;
  error_message: string | null;
  error_stack: string | null;
  retry_count: number;
  max_retries: number;
  status: 'pending' | 'processing' | 'resolved' | 'dead';
  created_at: string;
  resolved_at: string | null;
}

export interface DeadLetterStats {
  pending: number;
  processing: number;
  resolved: number;
  dead: number;
  total: number;
}

export async function enqueueDeadLetter(
  hotelId: string | null,
  source: string,
  payload: any,
  error: string,
  retryCount: number = 0,
  maxRetries: number = 3
): Promise<string> {
  const query = `
    INSERT INTO dead_letter_queue (hotel_id, source, payload, error_message, retry_count, max_retries)
    VALUES ($1, $2, $3, $4, $5, $6)
    RETURNING id
  `;
  const params = [hotelId, source, JSON.stringify(payload), error, retryCount, maxRetries];

  if (hotelId) {
    const result = await db.tenantQuery(hotelId, query, params);
    logger.info({ id: result.rows[0].id, source }, 'Dead letter enqueued');
    return result.rows[0].id;
  }

  const result = await db.query(query, params);
  logger.info({ id: result.rows[0].id, source }, 'Dead letter enqueued (cross-tenant)');
  return result.rows[0].id;
}

export async function getDeadLetters(
  hotelId: string,
  status?: string,
  limit: number = 50
): Promise<DeadLetterItem[]> {
  let query = `
    SELECT id, hotel_id, source, payload, error_message, error_stack,
           retry_count, max_retries, status, created_at, resolved_at
    FROM dead_letter_queue
    WHERE hotel_id = $1
  `;
  const params: any[] = [hotelId];

  if (status) {
    query += ` AND status = $2`;
    params.push(status);
  }

  query += ` ORDER BY created_at DESC LIMIT ${params.length + 1}`;
  params.push(limit);

  const result = await db.tenantQuery(hotelId, query, params);
  return result.rows.map((row: any) => ({
    ...row,
    payload: typeof row.payload === 'string' ? JSON.parse(row.payload) : row.payload,
  }));
}

export async function resolveDeadLetter(id: string): Promise<void> {
  const lookup = await db.query('SELECT hotel_id FROM dead_letter_queue WHERE id = $1', [id]);
  if (lookup.rowCount === 0) throw new Error('Dead letter not found');

  const hotelId = lookup.rows[0].hotel_id;
  if (hotelId) {
    await db.tenantQuery(
      hotelId,
      `UPDATE dead_letter_queue SET status = 'resolved', resolved_at = CURRENT_TIMESTAMP WHERE id = $1`,
      [id]
    );
  } else {
    await db.query(
      `UPDATE dead_letter_queue SET status = 'resolved', resolved_at = CURRENT_TIMESTAMP WHERE id = $1`,
      [id]
    );
  }

  logger.info({ id }, 'Dead letter resolved');
}

export async function retryDeadLetter(id: string): Promise<void> {
  const lookup = await db.query('SELECT * FROM dead_letter_queue WHERE id = $1', [id]);
  if (lookup.rowCount === 0) throw new Error('Dead letter not found');

  const item = lookup.rows[0];

  await resolveDeadLetter(id);

  const { enqueueRetry } = await import('@/lib/queue/retry-queue');
  await enqueueRetry(
    item.hotel_id,
    item.source,
    typeof item.payload === 'string' ? JSON.parse(item.payload) : item.payload,
    5,
    item.max_retries,
    10
  );

  logger.info({ id, source: item.source }, 'Dead letter moved to retry queue');
}

export async function getDeadLetterStats(hotelId: string): Promise<DeadLetterStats> {
  const query = `
    SELECT
      COUNT(*) FILTER (WHERE status = 'pending') AS pending,
      COUNT(*) FILTER (WHERE status = 'processing') AS processing,
      COUNT(*) FILTER (WHERE status = 'resolved') AS resolved,
      COUNT(*) FILTER (WHERE status = 'dead') AS dead,
      COUNT(*) AS total
    FROM dead_letter_queue
    WHERE hotel_id = $1
  `;
  const result = await db.tenantQuery(hotelId, query, [hotelId]);
  return result.rows[0] as DeadLetterStats;
}
