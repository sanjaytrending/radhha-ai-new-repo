import { getRedisClient } from './client';
import { db } from '../db/client';

const CONTEXT_PREFIX = 'chat_context:';
const TTL_SECONDS = 86400; // 24 hours

/**
 * Retrieves the active conversation context.
 * Prioritizes Redis for serverless speed, falling back to PostgreSQL JSONB conversation_context column.
 */
export async function getConversationContext(conversationId: string): Promise<Record<string, any>> {
  try {
    const redis = getRedisClient();
    if (redis) {
      const cached = await redis.get(`${CONTEXT_PREFIX}${conversationId}`);
      if (cached) {
        return JSON.parse(cached);
      }
    }
  } catch (redisErr) {
    console.warn('[Redis Context Cache Read Failure]:', redisErr);
  }

  // Fallback to database
  try {
    const res = await db.query(
      'SELECT conversation_context FROM conversations WHERE id = $1',
      [conversationId]
    );
    if (res.rowCount && res.rows[0]) {
      const context = res.rows[0].conversation_context;
      // Sync back to Redis in background if possible
      try {
        const redis = getRedisClient();
        if (redis && context) {
          await redis.set(`${CONTEXT_PREFIX}${conversationId}`, JSON.stringify(context), 'EX', TTL_SECONDS);
        }
      } catch (_) {}
      return context || {};
    }
  } catch (dbErr) {
    console.error('[DB Context Retrieval Failure]:', dbErr);
  }

  return {};
}

/**
 * Persists the active conversation context.
 * Updates both Redis and the persistent PostgreSQL database column in parallel.
 */
export async function setConversationContext(conversationId: string, context: Record<string, any>): Promise<void> {
  const jsonString = JSON.stringify(context);

  // 1. Write to Redis (cache)
  try {
    const redis = getRedisClient();
    if (redis) {
      await redis.set(`${CONTEXT_PREFIX}${conversationId}`, jsonString, 'EX', TTL_SECONDS);
    }
  } catch (redisErr) {
    console.warn('[Redis Context Cache Write Failure]:', redisErr);
  }

  // 2. Write to Postgres (persistence)
  try {
    await db.query(
      'UPDATE conversations SET conversation_context = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2',
      [jsonString, conversationId]
    );
  } catch (dbErr) {
    console.error('[DB Context Save Failure]:', dbErr);
  }
}
