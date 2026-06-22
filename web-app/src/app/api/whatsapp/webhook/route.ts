import { NextResponse } from 'next/server';
import crypto from 'crypto';
import { db } from '@/lib/db/client';
import { getChildLogger } from '@/lib/logger';

const logger = getChildLogger('whatsapp-webhook');
import { 
  saveMessage, 
  getHotelConfig, 
  updateConversationStatus, 
  logHandoverEvent, 
  updateConversationMode, 
  updateMessageDeliveryStatus 
} from '@/lib/db';
import { runRadhaAgent } from '@/lib/ai/agent';
import { generateEmbedding } from '@/lib/rag/embed';
import { relaySocketEvent } from '@/lib/socket/relay';
import { sendWhatsAppMessage, logWhatsAppMessagingCost } from '@/lib/whatsapp/api';
import { rateLimiter } from '@/lib/whatsapp/rate-limiter';
import { enqueueBackgroundJob } from '@/lib/jobs/worker';
import { Conversation } from '@/types';
import { logSecurityEvent } from '@/lib/security/audit';
import { notifyEscalation } from '@/lib/notifications';


// Webhook Verification (GET /api/whatsapp/webhook)
export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const mode = searchParams.get('hub.mode');
    const token = searchParams.get('hub.verify_token');
    const challenge = searchParams.get('hub.challenge');

    if (mode && token) {
      if (mode === 'subscribe' && token === process.env.WHATSAPP_VERIFY_TOKEN) {
        logger.info('[WhatsApp Webhook Verified] Successfully validated verify_token.');
        return new Response(challenge, { status: 200, headers: { 'Content-Type': 'text/plain' } });
      }
      logger.warn('[WhatsApp Webhook Verification Failed] Verify token mismatch.');
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }
    return NextResponse.json({ error: 'Bad Request' }, { status: 400 });
  } catch (err) {
    logger.error({ err }, '[GET Webhook verification exception]');
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

// RAG Vector search context lookup helper (reused for WhatsApp routing)
async function retrieveRAGContext(hotelId: string, query: string, provider: 'openai' | 'gemini'): Promise<string> {
  try {
    const embedModel = provider === 'openai' ? 'text-embedding-3-small' : 'text-embedding-004';
    const apiKey = provider === 'openai' ? process.env.OPENAI_API_KEY : process.env.GEMINI_API_KEY;
    if (!apiKey) return '';

    const embedRes = await generateEmbedding(provider, embedModel, apiKey, query);
    const searchQuery = `
      SELECT e.content, (1 - (e.embedding <=> $1::vector)) AS score
      FROM embeddings e
      JOIN knowledge_documents d ON e.document_id = d.id
      WHERE e.hotel_id = $2 
        AND d.is_active = TRUE
        AND (1 - (e.embedding <=> $1::vector)) >= 0.65
      ORDER BY score DESC
      LIMIT 3
    `;
    const searchRes = await db.query(searchQuery, [JSON.stringify(embedRes.embedding), hotelId]);
    return searchRes.rows.map(r => r.content).join('\n\n');
  } catch (err) {
    return '';
  }
}

// Async Background AI response routing to WhatsApp
async function processWhatsAppAIResponse(
  hotelId: string,
  guestName: string,
  guestPhone: string,
  guestMessage: string,
  conversation: Conversation
) {
  try {
    const hotel = await getHotelConfig(hotelId);
    if (!hotel) return;

    // Send typing state via WebSocket to update dashboard staff view
    await relaySocketEvent(hotelId, 'typing_indicator', {
      conversation_id: conversation.id,
      sender_type: 'ai',
      is_typing: true
    });

    const provider = hotel.model_config.provider;
    const ragContext = await retrieveRAGContext(hotelId, guestMessage, provider);

    // Call Agent
    const agentResult = await runRadhaAgent(
      { hotel, conversation, guestName },
      guestMessage,
      ragContext
    );

    // Turn off typing indicator
    await relaySocketEvent(hotelId, 'typing_indicator', {
      conversation_id: conversation.id,
      sender_type: 'ai',
      is_typing: false
    });

    if (agentResult.text.trim()) {
      // Fetch saved AI message row to get ID
      const lastMsgRes = await db.query(
        'SELECT * FROM messages WHERE conversation_id = $1 AND sender_type = \'ai\' ORDER BY timestamp DESC LIMIT 1',
        [conversation.id]
      );
      
      if (lastMsgRes.rowCount && lastMsgRes.rowCount > 0) {
        const aiMessageObj = lastMsgRes.rows[0];

        // Send Outbound WhatsApp text reply
        const outRes = await sendWhatsAppMessage(hotelId, conversation.id, guestPhone, {
          type: 'text',
          text: agentResult.text
        }, aiMessageObj.id);

        // Fetch refreshed message containing status & Meta message ID
        const refreshedMsgRes = await db.query('SELECT * FROM messages WHERE id = $1', [aiMessageObj.id]);
        const finalMsg = refreshedMsgRes.rows[0] || aiMessageObj;

        // Broadcast to Dashboard via Socket.io
        await relaySocketEvent(hotelId, 'new_message', {
          conversation_id: conversation.id,
          message: finalMsg
        });
      }
    }

    // Handle automated tool triggers with secure executor
    if (agentResult.toolCalls) {
      const { executeAITool } = await import('@/lib/ai/tool-executor');
      for (const tc of agentResult.toolCalls) {
        const toolResult = await executeAITool(hotelId, conversation.id, tc.name, tc.arguments);
        if (toolResult.success && toolResult.result) {
          if (tc.name === 'create_reservation') {
            const replyText = `✅ Booking Confirmed! Reference: ${toolResult.result.booking_reference}. Room: ${toolResult.result.room_number}. Total: ₹${toolResult.result.total_amount}.`;
            const savedMsg = await saveMessage(conversation.id, 'ai', 'Radha AI', replyText, null, { tool_executed: 'create_reservation' });
            await sendWhatsAppMessage(hotelId, conversation.id, guestPhone, {
              type: 'text',
              text: replyText
            }, savedMsg.id);
            await relaySocketEvent(hotelId, 'new_message', {
              conversation_id: conversation.id,
              message: savedMsg
            });
          } else if (tc.name === 'cancel_booking') {
            const replyText = `❌ Booking cancelled successfully. Reference: ${toolResult.result.booking_reference}.`;
            const savedMsg = await saveMessage(conversation.id, 'ai', 'Radha AI', replyText, null, { tool_executed: 'cancel_booking' });
            await sendWhatsAppMessage(hotelId, conversation.id, guestPhone, {
              type: 'text',
              text: replyText
            }, savedMsg.id);
            await relaySocketEvent(hotelId, 'new_message', {
              conversation_id: conversation.id,
              message: savedMsg
            });
          }
        }
      }
    }

  } catch (err) {
    logger.error({ err, hotelId, conversationId: conversation.id }, '[WhatsApp Background AI processing failed]');
    await relaySocketEvent(hotelId, 'typing_indicator', {
      conversation_id: conversation.id,
      sender_type: 'ai',
      is_typing: false
    });
  }
}

// Meta Webhook Events Handling (POST /api/whatsapp/webhook)
export async function POST(req: Request) {
  try {
    const clientIp = req.headers.get('x-forwarded-for') || '127.0.0.1';

    // 1. Webhook Global Endpoint Rate Limiting (60 requests/minute)
    const endpointLimit = await rateLimiter.isRateLimited('webhook_global', 60, 60);
    if (endpointLimit.limited) {
      return NextResponse.json({ error: 'Too Many Requests' }, { status: 429 });
    }

    const rawBody = await req.clone().text();
    const payload = JSON.parse(rawBody);
    logger.info({ payload }, '[WhatsApp Webhook Received POST Payload]');

    // 2. HMAC-SHA256 Webhook Signature Verification
    const signature = req.headers.get('x-hub-signature-256');
    const appSecret = process.env.WHATSAPP_APP_SECRET;
    const isDevMode = process.env.WHATSAPP_DEV_MODE === 'true';

    if (!isDevMode) {
      if (!signature || !appSecret) {
        logSecurityEvent(null, null, 'invalid_webhook_signature', 'high', clientIp, {
          reason: 'Missing signature header or app secret key configuration.'
        });
        return NextResponse.json({ error: 'Unauthorized signature missing.' }, { status: 401 });
      }

      const hmac = crypto.createHmac('sha256', appSecret);
      const digest = 'sha256=' + hmac.update(rawBody).digest('hex');

      try {
        const signatureMatch = crypto.timingSafeEqual(
          Buffer.from(signature),
          Buffer.from(digest)
        );
        if (!signatureMatch) {
          logSecurityEvent(null, null, 'invalid_webhook_signature', 'critical', clientIp, {
            reason: 'HMAC signature verification failed.'
          });
          return NextResponse.json({ error: 'Forbidden. Invalid signature.' }, { status: 403 });
        }
      } catch (err) {
        logSecurityEvent(null, null, 'invalid_webhook_signature', 'critical', clientIp, {
          reason: 'HMAC signature match operation failed.'
        });
        return NextResponse.json({ error: 'Forbidden. Signature format invalid.' }, { status: 403 });
      }
    }

    const entry = payload.entry?.[0];
    const changes = entry?.changes?.[0];
    const value = changes?.value;

    if (!value) {
      return NextResponse.json({ success: true, message: 'No change values present in payload' });
    }

    // --- Outbound Message Status Tracking Callback ---
    if (value.statuses && value.statuses.length > 0) {
      const statusObj = value.statuses[0];
      const messageId = statusObj.id; // Meta message ID
      const metaStatus = statusObj.status; // 'sent' | 'delivered' | 'read' | 'failed'
      
      const statusMapping: Record<string, 'queued' | 'sent' | 'delivered' | 'read' | 'failed'> = {
        'queued': 'queued',
        'sent': 'sent',
        'delivered': 'delivered',
        'read': 'read',
        'failed': 'failed'
      };
      const deliveryStatus = statusMapping[metaStatus] || 'sent';

      // Find message by message_uuid or idempotency_key matching Meta's message ID
      const findMsgQuery = `SELECT id, conversation_id FROM messages WHERE message_uuid = $1 OR idempotency_key = $1`;
      const findMsgRes = await db.query(findMsgQuery, [messageId]);

      if (findMsgRes.rowCount && findMsgRes.rowCount > 0) {
        const msgId = findMsgRes.rows[0].id;
        const convId = findMsgRes.rows[0].conversation_id;

        // Resolve Hotel tenant to broadcast
        const hotelQuery = `SELECT hotel_id FROM conversations WHERE id = $1`;
        const hotelRes = await db.query(hotelQuery, [convId]);
        const hotelId = hotelRes.rows[0]?.hotel_id;

        if (hotelId) {
          // Replay Protection Check for Status Callback
          const replayCheck = await db.query('SELECT 1 FROM whatsapp_webhook_replay WHERE webhook_message_id = $1', [messageId]);
          if (replayCheck.rows.length > 0) {
            logger.info({ messageId }, '[WhatsApp Replay Protection] Status callback duplicate bypassed');
            return NextResponse.json({ success: true, message: 'Status callback duplicate bypassed.' });
          }
          await db.query('INSERT INTO whatsapp_webhook_replay (webhook_message_id, hotel_id) VALUES ($1, $2)', [messageId, hotelId]);

          // Update Status in database
          await updateMessageDeliveryStatus(msgId, deliveryStatus);
          logger.info({ messageId, deliveryStatus }, '[WhatsApp Sync Status Updated]');

          // Relay delivery receipt state to Dashboard
          await relaySocketEvent(hotelId, 'delivery_receipt', {
            conversation_id: convId,
            message_id: msgId,
            delivery_status: deliveryStatus
          });
        }
      }
      return NextResponse.json({ success: true, message: 'Status callback processed' });
    }

    // --- Inbound Guest Message Callback ---
    if (value.messages && value.messages.length > 0) {
      const messageObj = value.messages[0];
      const contactObj = value.contacts?.[0];
      const phone = contactObj?.wa_id || messageObj.from; // pairing E.164 phone
      const guestName = contactObj?.profile?.name || 'Guest User';
      const messageId = messageObj.id; // Meta message ID for idempotency check

      // 1. Rate Limiting Check (Abstract Limiter)
      const limitResult = await rateLimiter.isRateLimited(`webhook:${phone}`, 20, 60);
      if (limitResult.limited) {
        logger.warn({ phone }, '[WhatsApp Webhook Rate Limited] Spam blocked');
        return NextResponse.json({ error: 'Too Many Requests' }, { status: 429 });
      }

      // 2. Resolve Multi-Number Account to identify Hotel Tenant
      const metadataPhoneId = value.metadata?.phone_number_id || process.env.WHATSAPP_PHONE_NUMBER_ID || 'mock_phone_id';
      const accountQuery = `SELECT hotel_id FROM whatsapp_accounts WHERE phone_number_id = $1 AND is_active = TRUE`;
      const accountResult = await db.query(accountQuery, [metadataPhoneId]);
      
      let hotelId: string;
      if (accountResult.rowCount === 0) {
        // Fallback to active hotel default for development
        const fallbackHotelRes = await db.query('SELECT id FROM hotels LIMIT 1');
        if (fallbackHotelRes.rowCount === 0) {
          return NextResponse.json({ error: 'No hotel registrations configured on server' }, { status: 404 });
        }
        hotelId = fallbackHotelRes.rows[0].id;
      } else {
        hotelId = accountResult.rows[0].hotel_id;
      }

      // Replay Protection Check for Inbound Guest Message
      const replayCheck = await db.query('SELECT 1 FROM whatsapp_webhook_replay WHERE webhook_message_id = $1', [messageId]);
      if (replayCheck.rows.length > 0) {
        logger.info({ messageId }, '[WhatsApp Replay Protection] Inbound message duplicate bypassed');
        return NextResponse.json({ success: true, message: 'Duplicate message bypassed.' });
      }
      await db.query('INSERT INTO whatsapp_webhook_replay (webhook_message_id, hotel_id) VALUES ($1, $2)', [messageId, hotelId]);


      // 3. Resolve Guest and Conversation
      const guestQuery = `
        SELECT id, hotel_id, name, email, phone, created_at
        FROM guests
        WHERE hotel_id = $1 AND phone = $2
      `;
      let guestRes = await db.query(guestQuery, [hotelId, phone]);
      let guestId: string;

      if (guestRes.rowCount === 0) {
        const createRes = await db.query(
          'INSERT INTO guests (hotel_id, name, phone) VALUES ($1, $2, $3) RETURNING id',
          [hotelId, guestName, phone]
        );
        guestId = createRes.rows[0].id;
      } else {
        guestId = guestRes.rows[0].id;
      }

      // Find or create conversation
      let convQuery = `
        SELECT id, responder_mode, status FROM conversations
        WHERE hotel_id = $1 AND guest_id = $2 AND platform = 'whatsapp'
        ORDER BY updated_at DESC LIMIT 1
      `;
      let convRes = await db.query(convQuery, [hotelId, guestId]);
      let conversation: Conversation;
      let isNewConv = false;

      if (convRes.rowCount === 0) {
        isNewConv = true;
        const createConv = await db.query(
          "INSERT INTO conversations (hotel_id, guest_id, platform, status, responder_mode, last_guest_message_at) VALUES ($1, $2, 'whatsapp', 'new', 'ai', CURRENT_TIMESTAMP) RETURNING *",
          [hotelId, guestId]
        );
        conversation = createConv.rows[0];
      } else {
        conversation = convRes.rows[0];
        // Update 24h conversation window tracker timestamp
        await db.query(
          "UPDATE conversations SET last_guest_message_at = CURRENT_TIMESTAMP, status = $1 WHERE id = $2",
          [conversation.responder_mode === 'ai' ? 'ai_handling' : 'waiting_for_staff', conversation.id]
        );
        conversation.status = conversation.responder_mode === 'ai' ? 'ai_handling' : 'waiting_for_staff';
      }

      // Track Inbound Pricing (Service category USD log for metrics)
      await logWhatsAppMessagingCost(hotelId, conversation.id, null, 'text', 'inbound', 'service', 0.015);

      // 4. Message Content & Media Job Delegation
      let messageText = '';
      let mediaUrl: string | null = null;
      const type = messageObj.type;
      let isMediaJob = false;

      if (type === 'text') {
        messageText = messageObj.text?.body || '';
      } else if (['image', 'document', 'audio', 'voice'].includes(type)) {
        const mediaData = messageObj[type];
        const mediaId = mediaData.id;
        const mimeType = mediaData.mime_type;
        const originalName = mediaData.filename || `${type}_attachment.${mimeType.split('/')[1] || 'bin'}`;
        
        messageText = `[Sent WhatsApp ${type.toUpperCase()} Attachment]`;
        isMediaJob = true;

        // Enqueue background processing & scan job, return 200 immediately
        await enqueueBackgroundJob(hotelId, 'media_processing', {
          conversationId: conversation.id,
          mediaId,
          mimeType,
          fileName: originalName
        });
      } else {
        messageText = `[Sent Unsupported WhatsApp type: ${type}]`;
      }

      // 5. Save Inbound Message with Idempotency UUID locks
      const savedMsg = await saveMessage(
        conversation.id,
        'guest',
        guestName,
        messageText,
        mediaUrl,
        { waba_message_type: type, processed_async: isMediaJob },
        'delivered', // Webhook delivery to us is verified
        messageId,
        messageId
      );

      // 6. Broadcast new conversation alert if applicable
      if (isNewConv) {
        await relaySocketEvent(hotelId, 'new_conversation', {
          conversation_id: conversation.id,
          guest_name: guestName
        });
      }

      // 7. Broadcast guest message event to staff dashboard
      await relaySocketEvent(hotelId, 'new_message', {
        conversation_id: conversation.id,
        message: savedMsg
      });

      // 8. AI Ingestion thread routing (Only for text messages, media is handled upon job completion)
      if (conversation.responder_mode === 'ai' && !isMediaJob) {
        processWhatsAppAIResponse(hotelId, guestName, phone, messageText, conversation);
      }

      return NextResponse.json({ success: true, message_id: savedMsg.id });
    }

    return NextResponse.json({ success: true, message: 'Payload acknowledged' });

  } catch (error) {
    logger.error({ err: error }, '[POST Webhook API Error]');
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Internal Server Error' },
      { status: 500 }
    );
  }
}
