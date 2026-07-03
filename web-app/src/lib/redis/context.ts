import { getRedisClient } from './client';
import { db } from '../db/client';

const CONTEXT_PREFIX = 'chat_context:';
const TTL_SECONDS = 86400; // 24 hours

/**
 * Resolves the hotel_id of a conversation by calling the SECURITY DEFINER
 * database helper function, bypassing initial RLS filters to establish context.
 */
async function resolveHotelId(conversationId: string): Promise<string | null> {
  try {
    const res = await db.query('SELECT get_conversation_hotel_id($1) as hotel_id', [conversationId]);
    if (res.rowCount && res.rows[0]) {
      return res.rows[0].hotel_id;
    }
  } catch (err) {
    console.error('[resolveHotelId Failed]:', err);
  }
  return null;
}

/**
 * Retrieves the active conversation context.
 * Prioritizes Redis for speed, falling back to PostgreSQL JSONB conversation_context column.
 * Ensures RLS is fully respected by setting current_hotel_id.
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

  // Fallback to database with tenant context set
  try {
    const hotelId = await resolveHotelId(conversationId);
    if (hotelId) {
      const res = await db.tenantQuery(
        hotelId,
        'SELECT conversation_context FROM conversations WHERE id = $1',
        [conversationId]
      );
      if (res.rowCount && res.rows[0]) {
        const context = res.rows[0].conversation_context;
        // Sync back to Redis cache
        try {
          const redis = getRedisClient();
          if (redis && context) {
            await redis.set(`${CONTEXT_PREFIX}${conversationId}`, JSON.stringify(context), 'EX', TTL_SECONDS);
          }
        } catch (_) {}
        return context || {};
      }
    }
  } catch (dbErr) {
    console.error('[DB Context Retrieval Failure]:', dbErr);
  }

  return {};
}

/**
 * Persists the active conversation context.
 * Updates both Redis and the PostgreSQL conversation_context column.
 * Ensures RLS is fully respected by setting current_hotel_id.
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

  // 2. Write to Postgres (persistence) with tenant context set
  try {
    const hotelId = await resolveHotelId(conversationId);
    if (hotelId) {
      await db.tenantQuery(
        hotelId,
        'UPDATE conversations SET conversation_context = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2',
        [jsonString, conversationId]
      );
    }
  } catch (dbErr) {
    console.error('[DB Context Save Failure]:', dbErr);
  }
}
