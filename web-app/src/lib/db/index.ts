import { db } from './client';
import { Guest, Conversation, Message, Hotel, Staff } from '@/types';

/**
 * Fetches recent message history for a conversation, ordered chronologically.
 */
export async function getConversationHistory(
  conversationId: string,
  limit: number = 20
): Promise<Message[]> {
  const query = `
    SELECT id, conversation_id, sender_type, sender_name, message, media_url, delivery_status, message_uuid, idempotency_key, timestamp, meta
    FROM messages
    WHERE conversation_id = $1
    ORDER BY timestamp DESC
    LIMIT $2
  `;
  const result = await db.query(query, [conversationId, limit]);
  // Reverse the array to return in chronological order
  return result.rows.reverse();
}

/**
 * Saves a new chat message to the messages table.
 * Implements PostgreSQL dummy ON CONFLICT update to return the existing row in case of duplicate idempotency keys.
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
  idempotencyKey: string | null = null
): Promise<Message> {
  const query = `
    INSERT INTO messages (
      conversation_id, sender_type, sender_name, message, media_url, delivery_status, message_uuid, idempotency_key, meta
    )
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
    ON CONFLICT (idempotency_key) DO UPDATE SET conversation_id = EXCLUDED.conversation_id
    RETURNING id, conversation_id, sender_type, sender_name, message, media_url, delivery_status, message_uuid, idempotency_key, timestamp, meta
  `;
  const result = await db.query(query, [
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
  await db.query(
    'UPDATE conversations SET updated_at = CURRENT_TIMESTAMP WHERE id = $1',
    [conversationId]
  );

  return result.rows[0];
}

/**
 * Fetches hotel information, including settings and AI configurations.
 */
export async function getHotelConfig(hotelId: string): Promise<Hotel | null> {
  const query = `
    SELECT id, name, address, settings, model_config, created_at
    FROM hotels
    WHERE id = $1
  `;
  const result = await db.query(query, [hotelId]);
  return result.rows[0] || null;
}

/**
 * Logs AI token consumption and transactional cost.
 */
export async function logAITokenUsage(
  hotelId: string,
  conversationId: string,
  messageId: string | null,
  provider: 'openai' | 'gemini',
  modelName: string,
  promptTokens: number,
  completionTokens: number,
  cost: number
): Promise<void> {
  const query = `
    INSERT INTO ai_token_logs (hotel_id, conversation_id, message_id, provider, model_name, prompt_tokens, completion_tokens, cost)
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
  `;
  await db.query(query, [
    hotelId,
    conversationId,
    messageId,
    provider,
    modelName,
    promptTokens,
    completionTokens,
    cost,
  ]);
}

/**
 * Resolves or initializes a guest and conversation record based on phone details.
 * Used primary for WhatsApp hook syncing.
 */
export async function getOrCreateWhatsAppConversation(
  hotelId: string,
  phone: string,
  name: string
): Promise<{ guest: Guest; conversation: Conversation }> {
  // Try to find the guest by phone number in this hotel
  let guestQuery = `
    SELECT id, hotel_id, name, email, phone, created_at
    FROM guests
    WHERE hotel_id = $1 AND phone = $2
  `;
  let guestResult = await db.query(guestQuery, [hotelId, phone]);
  let guest: Guest;

  if (guestResult.rowCount === 0) {
    // Create new guest
    const createGuestQuery = `
      INSERT INTO guests (hotel_id, name, phone)
      VALUES ($1, $2, $3)
      RETURNING id, hotel_id, name, email, phone, created_at
    `;
    const createResult = await db.query(createGuestQuery, [hotelId, name, phone]);
    guest = createResult.rows[0];
  } else {
    guest = guestResult.rows[0];
  }

  // Find or create active conversation for this guest on WhatsApp platform
  let convQuery = `
    SELECT id, hotel_id, guest_id, responder_mode, status, escalation_status, escalation_reason, assigned_staff_id, platform, created_at, updated_at
    FROM conversations
    WHERE hotel_id = $1 AND guest_id = $2 AND platform = 'whatsapp'
    ORDER BY updated_at DESC
    LIMIT 1
  `;
  let convResult = await db.query(convQuery, [hotelId, guest.id]);
  let conversation: Conversation;

  if (convResult.rowCount === 0) {
    const createConvQuery = `
      INSERT INTO conversations (hotel_id, guest_id, platform, responder_mode, status)
      VALUES ($1, $2, 'whatsapp', 'ai', 'new')
      RETURNING id, hotel_id, guest_id, responder_mode, status, escalation_status, escalation_reason, assigned_staff_id, platform, created_at, updated_at
    `;
    const createResult = await db.query(createConvQuery, [hotelId, guest.id]);
    conversation = createResult.rows[0];
  } else {
    conversation = convResult.rows[0];
  }

  return { guest, conversation };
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
  const pgClient = await db.getClient();
  try {
    await pgClient.query('BEGIN');

    // 1. If resolving or transferring, close the previous active handover log
    if (eventType === 'return_to_ai' || eventType === 'transfer') {
      const findActiveQuery = `
        SELECT id, start_time FROM handover_logs 
        WHERE conversation_id = $1 AND end_time IS NULL
        ORDER BY start_time DESC LIMIT 1
      `;
      const activeRes = await pgClient.query(findActiveQuery, [conversationId]);
      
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
        await pgClient.query(updateActiveQuery, [
          durationSeconds,
          eventType === 'return_to_ai' ? 'returned_to_ai' : 'transferred',
          activeLog.id
        ]);
      }
    }

    // 2. Insert the new log
    const insertQuery = `
      INSERT INTO handover_logs (
        conversation_id, staff_id, target_staff_id, event_type, handover_reason, start_time, resolution_status
      )
      VALUES ($1, $2, $3, $4, $5, CURRENT_TIMESTAMP, $6)
    `;
    await pgClient.query(insertQuery, [
      conversationId,
      staffId,
      targetStaffId,
      eventType,
      handoverReason,
      eventType === 'takeover' ? null : (eventType === 'return_to_ai' ? 'returned_to_ai' : 'transferred')
    ]);

    await pgClient.query('COMMIT');
  } catch (err) {
    await pgClient.query('ROLLBACK');
    console.error('[Handover Event Logging Failed]:', err);
    throw err;
  } finally {
    pgClient.release();
  }
}

/**
 * Switches the communication mode (AI vs Manual human responder) on a conversation.
 */
export async function updateConversationMode(
  conversationId: string,
  mode: 'ai' | 'human',
  staffId: string | null = null
): Promise<void> {
  const status = mode === 'ai' ? 'ai_handling' : 'human_handling';
  const query = `
    UPDATE conversations
    SET responder_mode = $1, assigned_staff_id = $2, status = $3, updated_at = CURRENT_TIMESTAMP
    WHERE id = $4
  `;
  await db.query(query, [mode, staffId, status, conversationId]);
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
  const pgClient = await db.getClient();
  try {
    await pgClient.query('BEGIN');

    // 1. Update the conversation assigned staff
    const updateConvQuery = `
      UPDATE conversations
      SET assigned_staff_id = $1, status = 'human_handling', updated_at = CURRENT_TIMESTAMP
      WHERE id = $2
    `;
    await pgClient.query(updateConvQuery, [targetStaffId, conversationId]);

    // 2. Adjust active workloads
    const decrementQuery = `
      UPDATE staff SET active_conversation_count = GREATEST(0, active_conversation_count - 1)
      WHERE user_id = $1
    `;
    await pgClient.query(decrementQuery, [currentStaffId]);

    const incrementQuery = `
      UPDATE staff SET active_conversation_count = active_conversation_count + 1
      WHERE user_id = $1
    `;
    await pgClient.query(incrementQuery, [targetStaffId]);

    // 3. Log the transfer event (which handles closing the previous takeover log)
    await logHandoverEvent(conversationId, currentStaffId, 'transfer', reason, targetStaffId);

    await pgClient.query('COMMIT');
  } catch (err) {
    await pgClient.query('ROLLBACK');
    console.error('[Conversation Transfer Transaction Failed]:', err);
    throw err;
  } finally {
    pgClient.release();
  }
}

/**
 * Updates conversation state status.
 */
export async function updateConversationStatus(
  conversationId: string,
  status: 'new' | 'active' | 'waiting_for_guest' | 'waiting_for_staff' | 'ai_handling' | 'human_handling' | 'resolved' | 'closed'
): Promise<void> {
  const query = `
    UPDATE conversations
    SET status = $1, updated_at = CURRENT_TIMESTAMP
    WHERE id = $2
  `;
  await db.query(query, [status, conversationId]);
}

/**
 * Updates message delivery and read status.
 */
export async function updateMessageDeliveryStatus(
  messageId: string,
  status: 'queued' | 'sent' | 'delivered' | 'read' | 'failed'
): Promise<void> {
  const query = `
    UPDATE messages
    SET delivery_status = $1
    WHERE id = $2
  `;
  await db.query(query, [status, messageId]);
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
  await db.query(query, [userId, hotelId, status]);
}

/**
 * Modifies the concurrent chat load count for a staff user.
 */
export async function adjustStaffConversationCount(
  userId: string,
  amount: number
): Promise<void> {
  const query = `
    UPDATE staff
    SET active_conversation_count = GREATEST(0, active_conversation_count + $1)
    WHERE user_id = $2
  `;
  await db.query(query, [amount, userId]);
}
