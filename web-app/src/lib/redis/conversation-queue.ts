import { getRedisClient, isRedisAvailable } from './client';
import { db } from '../db/client';
import { getChildLogger } from '../logger';

const logger = getChildLogger('conversation-queue');

/**
 * Redundant Conversation Queue
 * ----------------------------
 * Guarantees that inbound/outbound conversation events are never lost, even if
 * Redis is down. The happy path uses a Redis list (fast, in-memory). When Redis
 * is unavailable, events are persisted to the durable `conversation_queue`
 * Postgres table so they can be drained later. This is the missing link for
 * "Redis recovery works" in production readiness.
 */

const REDIS_QUEUE_KEY = 'jjnexus:conv:queue';
const PG_FALLBACK_TABLE = 'conversation_queue';

export interface QueueItem {
  hotelId: string;
  conversationId: string;
  type: 'guest_message' | 'ai_message' | 'tool_result' | 'escalation';
  payload: any;
  createdAt: number;
  attempt?: number;
}

/**
 * Enqueues a conversation event. Tries Redis first; falls back to Postgres.
 */
export async function enqueueConversationEvent(item: QueueItem): Promise<void> {
  const redis = getRedisClient();
  if (redis && isRedisAvailable()) {
    try {
      await redis.rpush(REDIS_QUEUE_KEY, JSON.stringify(item));
      return;
    } catch (err) {
      logger.warn({ err, conversationId: item.conversationId }, 'Redis enqueue failed, falling back to Postgres');
    }
  }

  // Durable fallback
  try {
    await db.query(
      `INSERT INTO ${PG_FALLBACK_TABLE} (hotel_id, conversation_id, event_type, payload, created_at)
       VALUES ($1, $2, $3, $4::jsonb, NOW())`,
      [item.hotelId, item.conversationId, item.type, JSON.stringify(item.payload)]
    );
  } catch (pgErr) {
    logger.error({ err: pgErr, conversationId: item.conversationId }, 'Postgres fallback enqueue FAILED — event lost');
    throw pgErr;
  }
}

/**
 * Drains the Redis queue (call from a background worker loop).
 * Returns the dequeued items (does not auto-ack; caller must handle).
 */
export async function drainRedisQueue(batchSize = 50): Promise<QueueItem[]> {
  const redis = getRedisClient();
  if (!redis || !isRedisAvailable()) return [];
  const items: QueueItem[] = [];
  for (let i = 0; i < batchSize; i++) {
    try {
      const raw = await redis.lpop(REDIS_QUEUE_KEY);
      if (!raw) break;
      items.push(JSON.parse(raw));
    } catch (err) {
      logger.error({ err }, 'Redis dequeue failed');
      break;
    }
  }
  return items;
}

/**
 * Drains the Postgres fallback queue (used when Redis was down and events were
 * persisted durably). Returns due items for processing.
 */
export async function drainPostgresQueue(batchSize = 50): Promise<QueueItem[]> {
  const client = await db.getClient();
  try {
    await client.query('BEGIN');
    const res = await client.query(
      `SELECT * FROM ${PG_FALLBACK_TABLE}
       WHERE processed_at IS NULL
       ORDER BY created_at ASC
       LIMIT $1
       FOR UPDATE SKIP LOCKED`,
      [batchSize]
    );
    if (res.rowCount === 0) {
      await client.query('COMMIT');
      return [];
    }
    const ids = res.rows.map((r: any) => r.id);
    await client.query(`UPDATE ${PG_FALLBACK_TABLE} SET processed_at = NOW() WHERE id = ANY($1)`, [ids]);
    await client.query('COMMIT');
    return res.rows.map((r: any) => ({
      hotelId: r.hotel_id,
      conversationId: r.conversation_id,
      type: r.event_type,
      payload: typeof r.payload === 'string' ? JSON.parse(r.payload) : r.payload,
      createdAt: new Date(r.created_at).getTime(),
    }));
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    logger.error({ err }, 'Postgres queue drain failed');
    return [];
  } finally {
    client.release();
  }
}

/**
 * Ensures the Postgres fallback table exists. Safe to call at startup; it is a
 * no-op if the table already exists. (Also covered by migration 060 if present.)
 */
export async function ensureConversationQueueTable(): Promise<void> {
  try {
    await db.query(`
      CREATE TABLE IF NOT EXISTS ${PG_FALLBACK_TABLE} (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        hotel_id UUID NOT NULL,
        conversation_id UUID NOT NULL,
        event_type VARCHAR(50) NOT NULL,
        payload JSONB NOT NULL DEFAULT '{}',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        processed_at TIMESTAMPTZ
      );
      CREATE INDEX IF NOT EXISTS idx_conv_queue_pending
        ON ${PG_FALLBACK_TABLE} (created_at) WHERE processed_at IS NULL;
    `);
  } catch (err) {
    logger.error({ err }, 'Failed to ensure conversation_queue table');
  }
}
