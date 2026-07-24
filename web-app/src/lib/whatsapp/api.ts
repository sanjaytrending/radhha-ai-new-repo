import { db } from '../db/client';
import { decryptSecret } from '../security/secrets';
import { getChildLogger } from '../logger';

const logger = getChildLogger('whatsapp-api');

// Category Cost Pricing Table (USD per region base estimate)
const WHATSAPP_PRICING: Record<string, number> = {
  marketing: 0.08,
  utility: 0.03,
  authentication: 0.04,
  service: 0.015, // Customer-initiated free-text window response
};

/**
 * Checks if the 24-hour conversation session window has expired.
 */
export async function checkSessionWindow(conversationId: string): Promise<{ active: boolean; hoursElapsed: number }> {
  const lookupRes = await db.query('SELECT get_conversation_hotel_id($1) as hotel_id', [conversationId]);
  const hotelId = lookupRes.rows[0]?.hotel_id;
  if (!hotelId) throw new Error('Conversation not found');

  const query = `SELECT last_guest_message_at FROM conversations WHERE id = $1`;
  const result = await db.tenantQuery(hotelId, query, [conversationId]);

  if (result.rowCount === 0 || !result.rows[0].last_guest_message_at) {
    return { active: false, hoursElapsed: 999 };
  }

  const lastMsgAt = new Date(result.rows[0].last_guest_message_at).getTime();
  const diffMs = Date.now() - lastMsgAt;
  const hoursElapsed = diffMs / (1000 * 60 * 60);

  return {
    active: hoursElapsed <= 24,
    hoursElapsed,
  };
}

/**
 * Resolves the active WhatsApp account for a hotel.
 * Supports multi-number accounts by fetching active registered numbers from the DB.
 */
export async function getActiveWhatsAppAccount(hotelId: string, phoneId?: string) {
  let query = `
    SELECT id, phone_number_id, waba_id, phone_number, display_name, verify_token, access_token, is_active 
    FROM whatsapp_accounts 
    WHERE hotel_id = $1 AND is_active = TRUE
  `;
  const params: any[] = [hotelId];

  if (phoneId) {
    query += ` AND phone_number_id = $2`;
    params.push(phoneId);
  }

  query += ` LIMIT 1`;
  const result = await db.tenantQuery(hotelId, query, params);

  if (result.rowCount === 0) {
    return null;
  }

  const row = result.rows[0];
  return {
    ...row,
    // decryptSecret handles both legacy 4-part format (from utils/crypto) and versioned 5-part format
    verify_token: decryptSecret(row.verify_token).decrypted,
    access_token: decryptSecret(row.access_token || '').decrypted,
  };
}

/**
 * @deprecated Use `saveMessage` from `@/lib/db` instead.
 * This function is functionally identical to saveMessage in db/index.ts.
 * All internal callers have been migrated. This will be removed in a future cleanup pass.
 */
export async function dbSaveMessage(
  conversationId: string,
  senderType: 'guest' | 'staff' | 'ai',
  senderName: string,
  message: string,
  mediaUrl: string | null = null,
  meta: Record<string, any> = {},
  deliveryStatus: 'queued' | 'sent' | 'delivered' | 'read' | 'failed' = 'queued',
  messageUuid: string | null = null,
  idempotencyKey: string | null = null
): Promise<any> {
  const lookupRes = await db.query('SELECT get_conversation_hotel_id($1) as hotel_id', [conversationId]);
  const hotelId = lookupRes.rows[0]?.hotel_id;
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
 * Logs WhatsApp messaging cost logs for billing analytics.
 */
export async function logWhatsAppMessagingCost(
  hotelId: string,
  conversationId: string,
  messageId: string | null,
  messageType: 'text' | 'template' | 'media' | 'audio',
  direction: 'inbound' | 'outbound',
  category: 'marketing' | 'utility' | 'authentication' | 'service',
  cost: number
): Promise<void> {
  const query = `
    INSERT INTO whatsapp_message_costs (hotel_id, conversation_id, message_id, message_type, direction, category, cost)
    VALUES ($1, $2, $3, $4, $5, $6, $7)
  `;
  await db.tenantQuery(hotelId, query, [hotelId, conversationId, messageId, messageType, direction, category, cost]);
}

/**
 * Sends an outbound WhatsApp Message (text, template, or media) with full status and cost logging.
 */
export async function sendWhatsAppMessage(
  hotelId: string,
  conversationId: string,
  toPhone: string,
  payload: {
    type: 'text' | 'template' | 'image';
    text?: string;
    templateName?: string;
    templateLanguage?: string;
    templateComponents?: any[];
    imageUrl?: string;
  },
  clientMessageId?: string // database ID of message already created in queued state
): Promise<{ success: boolean; messageId?: string; cost: number }> {
  // 1. Enforce 24-hour conversation window policies
  const session = await checkSessionWindow(conversationId);
  if (!session.active && payload.type === 'text') {
    throw new Error(
      `Meta Policy Violation: The 24-hour customer service window has expired (${session.hoursElapsed.toFixed(1)} hours elapsed). ` +
      `You are restricted from sending free-text messages. You must send an approved template instead.`
    );
  }

  // Calculate pricing cost
  const category = payload.type === 'template' ? 'utility' : payload.type === 'image' ? 'marketing' : 'service';
  const cost = WHATSAPP_PRICING[category] || 0.015;

  // 2. Resolve account (multi-number access check)
  const account = await getActiveWhatsAppAccount(hotelId);
  const isDev = process.env.WHATSAPP_DEV_MODE === 'true';

  const phoneId = account?.phone_number_id || process.env.WHATSAPP_PHONE_NUMBER_ID;
  const token = account?.access_token || process.env.WHATSAPP_TOKEN;

  if (!isDev) {
    if (!phoneId) {
      throw new Error('WHATSAPP_PHONE_NUMBER_ID is not configured in production.');
    }
    if (!token) {
      throw new Error('WHATSAPP_TOKEN is not configured in production.');
    }
    if (!process.env.WHATSAPP_APP_SECRET) {
      throw new Error('WHATSAPP_APP_SECRET is not configured in production.');
    }
  }

  const finalPhoneId = phoneId || 'mock_phone_id';
  const finalToken = token || 'mock_token';

  // 3. Save as queued in DB if not already created
  let messageRowId: string | null = clientMessageId || null;
  if (!messageRowId) {
    const messageContent = payload.type === 'text' 
      ? (payload.text || '') 
      : payload.type === 'image' 
        ? `[Sent WhatsApp Image]` 
        : `[Template Sent: ${payload.templateName}]`;

    const saved = await dbSaveMessage(
      conversationId,
      'ai',
      'System Outbound',
      messageContent,
      payload.type === 'image' ? (payload.imageUrl || null) : null,
      { template_name: payload.templateName || null, image_url: payload.imageUrl || null },
      'queued'
    );
    messageRowId = saved.id;
  }

  // 4. Format Meta Payload
  const body: any = {
    messaging_product: 'whatsapp',
    recipient_type: 'individual',
    to: toPhone,
  };

  if (payload.type === 'text') {
    body.type = 'text';
    body.text = { body: payload.text };
  } else if (payload.type === 'image') {
    body.type = 'image';
    body.image = { link: payload.imageUrl };
  } else {
    body.type = 'template';
    body.template = {
      name: payload.templateName,
      language: { code: payload.templateLanguage || 'en_US' },
      components: payload.templateComponents || [],
    };
  }

  const costMessageType = payload.type === 'image' ? 'media' : payload.type;

  // 5. Execute API dispatch (Bypass if in Development Mode)
  if (isDev) {
    const mockMessageId = `wamid.HBgL${Math.random().toString(36).substring(7).toUpperCase()}`;
    logger.info({ toPhone, phoneId: finalPhoneId, body }, '[WHATSAPP MOCK OUTBOUND] Mock message dispatched');

    // Update Status to sent
    await db.tenantQuery(
      hotelId,
      "UPDATE messages SET delivery_status = 'sent', message_uuid = $1, idempotency_key = $2 WHERE id = $3",
      [mockMessageId, mockMessageId, messageRowId]
    );

    // Track Outbound Cost
    await logWhatsAppMessagingCost(
      hotelId,
      conversationId,
      messageRowId,
      costMessageType,
      'outbound',
      category,
      cost
    );

    return { success: true, messageId: mockMessageId, cost };
  }

  const url = `https://graph.facebook.com/v20.0/${finalPhoneId}/messages`;
  const maxRetries = 3;
  let attempt = 0;
  const delay = 500; // ms
  let responseData: any = null;
  let responseStatus = 200;
  let lastError: any = null;

  while (attempt < maxRetries) {
    try {
      attempt++;
      
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${finalToken}`,
        },
        body: JSON.stringify(body),
      });

      responseStatus = response.status;
      responseData = await response.json().catch(() => null);

      if (response.ok && responseData) {
        break; // Success! Exit loop
      }

      // Check if error is transient (e.g. server error, rate limit)
      const isTransientStatus = responseStatus >= 500 || responseStatus === 429;
      const metaErrorCode = responseData?.error?.code;
      const isTransientMetaCode = metaErrorCode === 130429 || metaErrorCode === 131030 || metaErrorCode === 131009;

      if (!isTransientStatus && !isTransientMetaCode) {
        throw new Error(responseData?.error?.message || `Meta API error: ${responseStatus}`);
      }

      throw new Error(`Transient error (${responseStatus}): ${responseData?.error?.message || 'Meta server error'}`);
    } catch (err: any) {
      lastError = err;
      logger.warn({ err: err.message, attempt, conversationId }, 'Transient WhatsApp outbound send failure');
      if (attempt >= maxRetries) {
        break;
      }
      const jitter = Math.random() * 100;
      const backoff = delay * Math.pow(2, attempt - 1) + jitter;
      await new Promise((resolve) => setTimeout(resolve, backoff));
    }
  }

  if (!responseData || responseStatus >= 400) {
    const errorMsg = lastError?.message || responseData?.error?.message || 'Outbound dispatch timed out / failed';
    logger.error({ error: errorMsg, conversationId, messageRowId }, 'WhatsApp HTTP Outbound Dispatch Failed permanently after retries');
    // Update message status to failed
    await db.tenantQuery(
      hotelId,
      "UPDATE messages SET delivery_status = 'failed', meta = meta || $1::jsonb WHERE id = $2",
      [JSON.stringify({ error: errorMsg }), messageRowId]
    );
    throw lastError || new Error(errorMsg);
  }

  const messageId = responseData.messages?.[0]?.id;

  // Update message status to sent
  await db.tenantQuery(
    hotelId,
    "UPDATE messages SET delivery_status = 'sent', message_uuid = $1, idempotency_key = $2 WHERE id = $3",
    [messageId, messageId, messageRowId]
  );

  // Track Outbound Cost
  await logWhatsAppMessagingCost(
    hotelId,
    conversationId,
    messageRowId,
    costMessageType,
    'outbound',
    category,
    cost
  );

  return { success: true, messageId, cost };
}

/**
 * Synchronizes approved templates from Meta Graph API for a specific hotel.
 */
export async function syncHotelWhatsAppTemplates(hotelId: string): Promise<void> {
  const account = await getActiveWhatsAppAccount(hotelId);
  const wabaId = account?.waba_id || process.env.WHATSAPP_WABA_ID;
  const token = account?.access_token || process.env.WHATSAPP_TOKEN;
  const isDev = process.env.WHATSAPP_DEV_MODE === 'true';

  if (!isDev) {
    if (!wabaId) {
      throw new Error('WHATSAPP_WABA_ID is not configured in production.');
    }
    if (!token) {
      throw new Error('WHATSAPP_TOKEN is not configured in production.');
    }
    if (!process.env.WHATSAPP_APP_SECRET) {
      throw new Error('WHATSAPP_APP_SECRET is not configured in production.');
    }
  }

  const finalToken = token || 'mock_token';

  if (!wabaId) {
    logger.warn({ hotelId }, 'Template Sync Bypass: No WABA ID configured');
    return;
  }

  logger.info({ wabaId, hotelId }, 'Fetching WhatsApp templates for WABA');

  let metaTemplates: any[] = [];

  if (isDev) {
    // Generate mock templates for local testing
    metaTemplates = [
      {
        name: 'booking_confirmation',
        language: 'en_US',
        category: 'UTILITY',
        status: 'APPROVED',
        components: [
          { type: 'HEADER', format: 'TEXT', text: 'Booking Confirmed!' },
          { type: 'BODY', text: 'Hello {{1}}, your booking at {{2}} has been confirmed for {{3}}.' },
        ],
        id: 'mock_tpl_confirm_1',
      },
      {
        name: 'checkin_reminder',
        language: 'en_US',
        category: 'UTILITY',
        status: 'APPROVED',
        components: [
          { type: 'BODY', text: 'Hi {{1}}, this is a reminder that check-in starts at 3 PM tomorrow. See you soon!' },
        ],
        id: 'mock_tpl_reminder_1',
      },
    ];
  } else {
    try {
      const url = `https://graph.facebook.com/v20.0/${wabaId}/message_templates`;
      const response = await fetch(url, {
        headers: { Authorization: `Bearer ${finalToken}` },
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error?.message || 'Meta templates query failed');
      metaTemplates = data.data || [];
    } catch (err) {
      logger.error({ err, wabaId, hotelId }, 'Template Sync Failure');
      throw err;
    }
  }

  // Upsert templates into database
  for (const tpl of metaTemplates) {
    const query = `
      INSERT INTO whatsapp_templates (hotel_id, name, language, category, components, status, meta_template_id, updated_at)
      VALUES ($1, $2, $3, $4, $5, $6, $7, CURRENT_TIMESTAMP)
      ON CONFLICT (hotel_id, name, language) 
      DO UPDATE SET 
        category = EXCLUDED.category,
        components = EXCLUDED.components,
        status = EXCLUDED.status,
        meta_template_id = EXCLUDED.meta_template_id,
        updated_at = CURRENT_TIMESTAMP
    `;
    await db.tenantQuery(hotelId, query, [
      hotelId,
      tpl.name,
      tpl.language,
      tpl.category || 'UTILITY',
      JSON.stringify(tpl.components || []),
      tpl.status || 'APPROVED',
      tpl.id,
    ]);
  }

  logger.info({ templatesCount: metaTemplates.length, hotelId }, 'WhatsApp Template Sync Success');
}
