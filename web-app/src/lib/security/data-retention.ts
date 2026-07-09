import { db } from '../db/client';

const DEFAULT_RETENTION_DAYS = 365;
const DEFAULT_GUEST_ANON_DAYS = 730;

export async function getDataRetentionPolicy(hotelId: string) {
  const res = await db.tenantQuery(
    hotelId,
    `SELECT settings FROM hotels WHERE id = $1`,
    [hotelId]
  );
  if (res.rows.length === 0) {
    const policy = {
      message_retention_days: DEFAULT_RETENTION_DAYS,
      guest_anonymize_days: DEFAULT_GUEST_ANON_DAYS,
      audit_log_retention_days: DEFAULT_RETENTION_DAYS,
      conversation_archive_days: DEFAULT_RETENTION_DAYS,
      data_sharing_consent: false,
      marketing_opt_in: false,
      privacy_policy_version: '1.0',
    };
    await db.tenantQuery(
      hotelId,
      `UPDATE hotels SET settings = COALESCE(settings, '{}'::jsonb) || $1 WHERE id = $2`,
      [JSON.stringify({ data_retention: policy }), hotelId]
    );
    return policy;
  }
  const settings = typeof res.rows[0].settings === 'string'
    ? JSON.parse(res.rows[0].settings)
    : (res.rows[0].settings || {});
  const defaultPolicy = {
    message_retention_days: DEFAULT_RETENTION_DAYS,
    guest_anonymize_days: DEFAULT_GUEST_ANON_DAYS,
    audit_log_retention_days: DEFAULT_RETENTION_DAYS,
    conversation_archive_days: DEFAULT_RETENTION_DAYS,
    data_sharing_consent: false,
    marketing_opt_in: false,
    privacy_policy_version: '1.0',
  };
  return { ...defaultPolicy, ...(settings.data_retention || {}) };
}

export async function applyRetentionPolicy(hotelId: string) {
  const policy = await getDataRetentionPolicy(hotelId);
  const results: Record<string, any> = {};

  const msgRes = await db.tenantQuery(
    hotelId,
    `DELETE FROM messages
     WHERE id IN (
       SELECT m.id FROM messages m
       JOIN conversations c ON m.conversation_id = c.id
       WHERE c.hotel_id = $1
         AND m.timestamp < CURRENT_DATE - CAST($2 AS INTEGER)
     )
     RETURNING id`,
    [hotelId, policy.message_retention_days]
  );
  results.messages_deleted = msgRes.rowCount || 0;

  const convRes = await db.tenantQuery(
    hotelId,
    `UPDATE conversations
     SET is_archived = TRUE
     WHERE hotel_id = $1
       AND updated_at < CURRENT_DATE - CAST($2 AS INTEGER)
       AND is_archived = FALSE`,
    [hotelId, policy.conversation_archive_days]
  );
  results.conversations_archived = convRes.rowCount || 0;

  const anonRes = await db.tenantQuery(
    hotelId,
    `UPDATE guests
     SET name = 'Anonymous Guest',
         email = NULL,
         phone = NULL
     WHERE hotel_id = $1
       AND updated_at < CURRENT_DATE - CAST($2 AS INTEGER)
       AND name != 'Anonymous Guest'
     RETURNING id`,
    [hotelId, policy.guest_anonymize_days]
  );
  results.guests_anonymized = anonRes.rowCount || 0;

  const auditRes = await db.tenantQuery(
    hotelId,
    `DELETE FROM audit_logs
     WHERE hotel_id = $1
       AND timestamp < CURRENT_DATE - CAST($2 AS INTEGER)
     RETURNING id`,
    [hotelId, policy.audit_log_retention_days]
  );
  results.audit_logs_deleted = auditRes.rowCount || 0;

  return results;
}

export async function anonymizeGuest(hotelId: string, guestId: string) {
  const res = await db.tenantQuery(
    hotelId,
    `UPDATE guests
     SET name = 'Anonymous Guest',
         email = NULL,
         phone = NULL,
         updated_at = CURRENT_TIMESTAMP
     WHERE hotel_id = $1 AND id = $2
     RETURNING id`,
    [hotelId, guestId]
  );
  if (res.rows.length === 0) {
    throw new Error('Guest not found');
  }
  return { success: true, guest_id: guestId };
}

export async function exportGuestData(hotelId: string, guestId: string) {
  const guestRes = await db.tenantQuery(
    hotelId,
    `SELECT id, name, email, phone, created_at, updated_at
     FROM guests WHERE hotel_id = $1 AND id = $2`,
    [hotelId, guestId]
  );
  if (guestRes.rows.length === 0) {
    throw new Error('Guest not found');
  }

  const bookingsRes = await db.tenantQuery(
    hotelId,
    `SELECT id, booking_reference, check_in, check_out, status, total_amount, source, created_at
     FROM bookings WHERE hotel_id = $1 AND guest_id = $2
     ORDER BY created_at DESC`,
    [hotelId, guestId]
  );

  const conversationsRes = await db.tenantQuery(
    hotelId,
    `SELECT id, responder_mode, status, platform, created_at, updated_at
     FROM conversations WHERE hotel_id = $1 AND guest_id = $2
     ORDER BY created_at DESC`,
    [hotelId, guestId]
  );

  const convIds = conversationsRes.rows.map((r: any) => r.id);
  let messages: any[] = [];
  if (convIds.length > 0) {
    const messagesRes = await db.tenantQuery(
      hotelId,
      `SELECT id, conversation_id, sender_type, sender_name, message, delivery_status, timestamp
       FROM messages WHERE conversation_id = ANY($1::uuid[])
       ORDER BY timestamp ASC`,
      [convIds]
    );
    messages = messagesRes.rows;
  }

  return {
    guest: guestRes.rows[0],
    bookings: bookingsRes.rows,
    conversations: conversationsRes.rows,
    messages,
    exported_at: new Date().toISOString(),
  };
}

export async function deleteGuestData(hotelId: string, guestId: string) {
  await db.tenantTransaction(hotelId, async (client) => {
    const msgIdsRes = await client.query(
      `SELECT m.id FROM messages m
       JOIN conversations c ON m.conversation_id = c.id
       WHERE c.hotel_id = $1 AND c.guest_id = $2`,
      [hotelId, guestId]
    );
    const msgIds = msgIdsRes.rows.map((r: any) => r.id);

    if (msgIds.length > 0) {
      await client.query(`DELETE FROM ai_token_logs WHERE message_id = ANY($1::uuid[])`, [msgIds]);
      await client.query(`DELETE FROM messages WHERE id = ANY($1::uuid[])`, [msgIds]);
    }

    await client.query(
      `DELETE FROM conversations WHERE hotel_id = $1 AND guest_id = $2`,
      [hotelId, guestId]
    );

    await client.query(
      `DELETE FROM bookings WHERE hotel_id = $1 AND guest_id = $2`,
      [hotelId, guestId]
    );

    await client.query(
      `DELETE FROM guest_preferences WHERE hotel_id = $1 AND guest_id = $2`,
      [hotelId, guestId]
    );

    await client.query(
      `DELETE FROM guest_occasions WHERE hotel_id = $1 AND guest_id = $2`,
      [hotelId, guestId]
    );

    await client.query(
      `DELETE FROM guest_sentiment_logs WHERE hotel_id = $1 AND guest_id = $2`,
      [hotelId, guestId]
    );

    await client.query(
      `DELETE FROM guest_feedback WHERE hotel_id = $1 AND guest_id = $2`,
      [hotelId, guestId]
    );

    await client.query(
      `DELETE FROM payment_links WHERE hotel_id = $1 AND guest_id = $2`,
      [hotelId, guestId]
    );

    await client.query(
      `DELETE FROM guests WHERE hotel_id = $1 AND id = $2`,
      [hotelId, guestId]
    );
  });

  return { success: true, guest_id: guestId };
}

export async function getDataRetentionStats(hotelId: string) {
  const messageCountRes = await db.tenantQuery(
    hotelId,
    `SELECT COUNT(*)::integer as total_messages
     FROM messages m
     JOIN conversations c ON m.conversation_id = c.id
     WHERE c.hotel_id = $1`,
    [hotelId]
  );

  const guestCountRes = await db.tenantQuery(
    hotelId,
    `SELECT
       COUNT(*)::integer as total_guests,
       COUNT(*) FILTER (WHERE name = 'Anonymous Guest')::integer as anonymized_guests
     FROM guests WHERE hotel_id = $1`,
    [hotelId]
  );

  const conversationCountRes = await db.tenantQuery(
    hotelId,
    `SELECT
       COUNT(*)::integer as total_conversations,
       COUNT(*) FILTER (WHERE is_archived = TRUE)::integer as archived_conversations
     FROM conversations WHERE hotel_id = $1`,
    [hotelId]
  );

  const auditLogCountRes = await db.tenantQuery(
    hotelId,
    `SELECT COUNT(*)::integer as total_audit_logs
     FROM audit_logs WHERE hotel_id = $1`,
    [hotelId]
  );

  const oldestMessageRes = await db.tenantQuery(
    hotelId,
    `SELECT MIN(m.timestamp)::text as oldest_message
     FROM messages m
     JOIN conversations c ON m.conversation_id = c.id
     WHERE c.hotel_id = $1`,
    [hotelId]
  );

  return {
    total_messages: parseInt(messageCountRes.rows[0]?.total_messages || '0', 10),
    total_guests: parseInt(guestCountRes.rows[0]?.total_guests || '0', 10),
    anonymized_guests: parseInt(guestCountRes.rows[0]?.anonymized_guests || '0', 10),
    total_conversations: parseInt(conversationCountRes.rows[0]?.total_conversations || '0', 10),
    archived_conversations: parseInt(conversationCountRes.rows[0]?.archived_conversations || '0', 10),
    total_audit_logs: parseInt(auditLogCountRes.rows[0]?.total_audit_logs || '0', 10),
    oldest_message_date: oldestMessageRes.rows[0]?.oldest_message || null,
  };
}
