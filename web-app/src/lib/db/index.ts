import { db } from './client';
import { Guest, Conversation, Message, Hotel } from '../../types';
import { getCachedHotelConfig } from '../redis/query-cache';
import { PoolClient } from 'pg';

/**
 * Fetches recent message history for a conversation, ordered chronologically.
 * Accepts optional hotelId to avoid a redundant DB lookup when the caller already knows it.
 */
export async function getConversationHistory(
  conversationId: string,
  limit: number = 20,
  knownHotelId?: string // Optional: skip get_conversation_hotel_id() if caller already has it
): Promise<Message[]> {
  let hotelId = knownHotelId;
  if (!hotelId) {
    const lookupRes = await db.query('SELECT get_conversation_hotel_id($1) as hotel_id', [conversationId]);
    hotelId = lookupRes.rows[0]?.hotel_id;
  }
  if (!hotelId) throw new Error('Conversation not found');

  const query = `
    SELECT id, conversation_id, sender_type, sender_name, message, media_url, delivery_status, message_uuid, idempotency_key, timestamp, meta
    FROM messages
    WHERE conversation_id = $1
    ORDER BY timestamp DESC
    LIMIT $2
  `;
  const result = await db.tenantQuery(hotelId, query, [conversationId, limit]);
  // Reverse the array to return in chronological order
  return result.rows.reverse();
}

/**
 * Saves a new chat message to the messages table.
 * Implements PostgreSQL dummy ON CONFLICT update to return the existing row in case of duplicate idempotency keys.
 * Accepts optional knownHotelId to skip the get_conversation_hotel_id() lookup.
 */
export async function saveMessage(
  conversationId: string,
  senderType: 'guest' | 'staff' | 'ai',
  senderName: string,
  message: string,
  mediaUrl: string | null = null,
  meta: Record<string, any> = {},
  deliveryStatus: 'queued' | 'sent' | 'delivered' | 'read' | 'failed' = 'sent',
  messageUuid: string | null = null,
  idempotencyKey: string | null = null,
  knownHotelId?: string // Optional: skip DB lookup if caller already has hotel_id
): Promise<Message> {
  let hotelId = knownHotelId;
  if (!hotelId) {
    const lookupRes = await db.query('SELECT get_conversation_hotel_id($1) as hotel_id', [conversationId]);
    hotelId = lookupRes.rows[0]?.hotel_id;
  }
  if (!hotelId) throw new Error('Conversation not found');

  return db.tenantTransaction(hotelId, async (client) => {
    const query = `
      INSERT INTO messages (
        conversation_id, sender_type, sender_name, message, media_url, delivery_status, message_uuid, idempotency_key, meta
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
      ON CONFLICT (idempotency_key) DO UPDATE SET conversation_id = EXCLUDED.conversation_id
      RETURNING id, conversation_id, sender_type, sender_name, message, media_url, delivery_status, message_uuid, idempotency_key, timestamp, meta
    `;
    const result = await client.query(query, [
      conversationId,
      senderType,
      senderName,
      message,
      mediaUrl,
      deliveryStatus,
      messageUuid,
      idempotencyKey,
      JSON.stringify(meta),
    ]);

    // Touch conversation updated_at
    await client.query(
      'UPDATE conversations SET updated_at = CURRENT_TIMESTAMP WHERE id = $1',
      [conversationId]
    );

    return result.rows[0];
  });
}

/**
 * Fetches hotel information, including settings and AI configurations.
 * Results are Redis-cached via the unified query-cache layer (TTL: 10 minutes by default).
 */
export async function getHotelConfig(hotelId: string): Promise<Hotel | null> {
  return getCachedHotelConfig(hotelId, async () => {
    const query = `
      SELECT id, name, address, settings, model_config, created_at
      FROM hotels
      WHERE id = $1
    `;
    const result = await db.tenantQuery(hotelId, query, [hotelId]);
    return result.rows[0] || null;
  });
}

/**
 * Logs AI token consumption and transactional cost.
 */
export async function logAITokenUsage(
  hotelId: string,
  conversationId: string,
  messageId: string | null,
  provider: 'openai' | 'gemini' | 'xai' | 'groq' | 'grok',
  modelName: string,
  promptTokens: number,
  completionTokens: number,
  cost: number,
  responseTimeMs?: number | null,
  status: 'success' | 'failed' = 'success',
  errorMessage?: string | null,
  fallbackCount: number = 0
): Promise<void> {
  const query = `
    INSERT INTO ai_token_logs (
      hotel_id, conversation_id, message_id, provider, model_name, 
      prompt_tokens, completion_tokens, cost, response_time_ms, 
      status, error_message, fallback_count
    )
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
  `;
  await db.tenantQuery(hotelId, query, [
    hotelId,
    conversationId,
    messageId,
    provider,
    modelName,
    promptTokens,
    completionTokens,
    cost,
    responseTimeMs ?? null,
    status,
    errorMessage ?? null,
    fallbackCount,
  ]);
}

/**
 * Private helper to close the active handover log for a conversation.
 */
async function closeActiveHandoverLog(
  client: PoolClient,
  conversationId: string,
  resolutionStatus: 'returned_to_ai' | 'transferred'
): Promise<void> {
  const findActiveQuery = `
    SELECT id, start_time FROM handover_logs 
    WHERE conversation_id = $1 AND end_time IS NULL
    ORDER BY start_time DESC LIMIT 1
  `;
  const activeRes = await client.query(findActiveQuery, [conversationId]);

  if (activeRes.rowCount && activeRes.rowCount > 0) {
    const activeLog = activeRes.rows[0];
    const startTime = new Date(activeLog.start_time).getTime();
    const endTime = Date.now();
    const durationSeconds = Math.round((endTime - startTime) / 1000);

    const updateActiveQuery = `
      UPDATE handover_logs 
      SET end_time = CURRENT_TIMESTAMP, duration = $1, resolution_status = $2
      WHERE id = $3
    `;
    await client.query(updateActiveQuery, [
      durationSeconds,
      resolutionStatus,
      activeLog.id
    ]);
  }
}

/**
 * Logs takeover modifications to handover_logs, closing any active logs for the same conversation first.
 */
export async function logHandoverEvent(
  conversationId: string,
  staffId: string | null,
  eventType: 'takeover' | 'return_to_ai' | 'transfer',
  handoverReason: 'guest_requested_human' | 'negative_sentiment' | 'booking_issue' | 'payment_issue' | 'vip_guest' | 'manual_takeover' = 'manual_takeover',
  targetStaffId: string | null = null
): Promise<void> {
  const lookupRes = await db.query('SELECT get_conversation_hotel_id($1) as hotel_id', [conversationId]);
  const hotelId = lookupRes.rows[0]?.hotel_id;
  if (!hotelId) throw new Error('Conversation not found');

  return db.tenantTransaction(hotelId, async (client) => {
    // 1. If resolving or transferring, close the previous active handover log
    if (eventType === 'return_to_ai' || eventType === 'transfer') {
      await closeActiveHandoverLog(
        client,
        conversationId,
        eventType === 'return_to_ai' ? 'returned_to_ai' : 'transferred'
      );
    }

    // 2. Insert the new log
    const insertQuery = `
      INSERT INTO handover_logs (
        conversation_id, staff_id, target_staff_id, event_type, handover_reason, start_time, resolution_status
      )
      VALUES ($1, $2, $3, $4, $5, CURRENT_TIMESTAMP, $6)
    `;
    await client.query(insertQuery, [
      conversationId,
      staffId,
      targetStaffId,
      eventType,
      handoverReason,
      eventType === 'takeover' ? null : (eventType === 'return_to_ai' ? 'returned_to_ai' : 'transferred')
    ]);
  });
}

/**
 * Switches the communication mode (AI vs Manual human responder) on a conversation.
 */
export async function updateConversationMode(
  conversationId: string,
  mode: 'ai' | 'human',
  staffId: string | null = null
): Promise<void> {
  const lookupRes = await db.query('SELECT get_conversation_hotel_id($1) as hotel_id', [conversationId]);
  const hotelId = lookupRes.rows[0]?.hotel_id;
  if (!hotelId) throw new Error('Conversation not found');

  const status = mode === 'ai' ? 'ai_handling' : 'human_handling';
  const query = `
    UPDATE conversations
    SET responder_mode = $1, assigned_staff_id = $2, status = $3, updated_at = CURRENT_TIMESTAMP
    WHERE id = $4
  `;
  await db.tenantQuery(hotelId, query, [mode, staffId, status, conversationId]);
}

/**
 * Executes a staff-to-staff conversation transfer in a transaction.
 */
export async function transferConversationOwnership(
  conversationId: string,
  currentStaffId: string,
  targetStaffId: string,
  reason: 'guest_requested_human' | 'negative_sentiment' | 'booking_issue' | 'payment_issue' | 'vip_guest' | 'manual_takeover'
): Promise<void> {
  const lookupRes = await db.query('SELECT get_conversation_hotel_id($1) as hotel_id', [conversationId]);
  const hotelId = lookupRes.rows[0]?.hotel_id;
  if (!hotelId) throw new Error('Conversation not found');

  return db.tenantTransaction(hotelId, async (client) => {
    // 1. Update the conversation assigned staff
    const updateConvQuery = `
      UPDATE conversations
      SET assigned_staff_id = $1, status = 'human_handling', updated_at = CURRENT_TIMESTAMP
      WHERE id = $2
    `;
    await client.query(updateConvQuery, [targetStaffId, conversationId]);

    // 2. Adjust active workloads
    const decrementQuery = `
      UPDATE staff SET active_conversation_count = GREATEST(0, active_conversation_count - 1)
      WHERE user_id = $1
    `;
    await client.query(decrementQuery, [currentStaffId]);

    const incrementQuery = `
      UPDATE staff SET active_conversation_count = active_conversation_count + 1
      WHERE user_id = $1
    `;
    await client.query(incrementQuery, [targetStaffId]);

    // 3. Close the previous active handover log inside the transaction
    await closeActiveHandoverLog(client, conversationId, 'transferred');

    // 4. Insert the new log
    const insertQuery = `
      INSERT INTO handover_logs (
        conversation_id, staff_id, target_staff_id, event_type, handover_reason, start_time, resolution_status
      )
      VALUES ($1, $2, $3, 'transfer', $4, CURRENT_TIMESTAMP, 'transferred')
    `;
    await client.query(insertQuery, [conversationId, currentStaffId, targetStaffId, reason]);
  });
}

/**
 * Updates conversation state status.
 */
export async function updateConversationStatus(
  conversationId: string,
  status: 'new' | 'active' | 'waiting_for_guest' | 'waiting_for_staff' | 'ai_handling' | 'human_handling' | 'resolved' | 'closed'
): Promise<void> {
  const lookupRes = await db.query('SELECT get_conversation_hotel_id($1) as hotel_id', [conversationId]);
  const hotelId = lookupRes.rows[0]?.hotel_id;
  if (!hotelId) throw new Error('Conversation not found');

  const query = `
    UPDATE conversations
    SET status = $1, updated_at = CURRENT_TIMESTAMP
    WHERE id = $2
  `;
  await db.tenantQuery(hotelId, query, [status, conversationId]);
}

/**
 * Updates message delivery and read status.
 */
export async function updateMessageDeliveryStatus(
  messageId: string,
  status: 'queued' | 'sent' | 'delivered' | 'read' | 'failed'
): Promise<void> {
  const lookupRes = await db.query('SELECT get_message_hotel_id($1) as hotel_id', [messageId]);
  const hotelId = lookupRes.rows[0]?.hotel_id;
  if (!hotelId) throw new Error('Message/Conversation not found');

  const query = `
    UPDATE messages
    SET delivery_status = $1
    WHERE id = $2
  `;
  await db.tenantQuery(hotelId, query, [status, messageId]);
}

/**
 * Updates staff presence online/offline status and touches last_seen.
 */
export async function updateStaffPresence(
  userId: string,
  hotelId: string,
  status: 'online' | 'offline'
): Promise<void> {
  const query = `
    INSERT INTO staff (user_id, hotel_id, status, last_seen, active_conversation_count)
    VALUES (
      $1, $2, $3, CURRENT_TIMESTAMP, 
      (SELECT COUNT(*) FROM conversations WHERE assigned_staff_id = $1 AND status IN ('active', 'human_handling'))
    )
    ON CONFLICT (user_id) DO UPDATE SET 
      status = EXCLUDED.status, 
      last_seen = CURRENT_TIMESTAMP,
      active_conversation_count = (SELECT COUNT(*) FROM conversations WHERE assigned_staff_id = EXCLUDED.user_id AND status IN ('active', 'human_handling'))
  `;
  await db.tenantQuery(hotelId, query, [userId, hotelId, status]);
}

/**
 * Modifies the concurrent chat load count for a staff user.
 */
export async function adjustStaffConversationCount(
  userId: string,
  amount: number
): Promise<void> {
  const lookupRes = await db.query('SELECT get_staff_hotel_id($1) as hotel_id', [userId]);
  const hotelId = lookupRes.rows[0]?.hotel_id;
  if (!hotelId) throw new Error('Staff not found');

  const query = `
    UPDATE staff
    SET active_conversation_count = GREATEST(0, active_conversation_count + $1)
    WHERE user_id = $2
  `;
  await db.tenantQuery(hotelId, query, [amount, userId]);
}

export { getConversationsForHotel } from './conversations';
