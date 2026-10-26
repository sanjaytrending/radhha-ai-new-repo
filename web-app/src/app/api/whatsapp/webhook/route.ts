import { NextResponse } from 'next/server';
import crypto from 'crypto';
import { db } from '@/lib/db/client';
import { getChildLogger } from '@/lib/logger';

const logger = getChildLogger('whatsapp-webhook');
import {
  saveMessage,
  getHotelConfig,
  updateMessageDeliveryStatus
} from '@/lib/db';
import { runRadhaAgent, synthesizeToolResults, ToolTurnResult } from '@/lib/ai/agent';
import { getContext } from '@/lib/rag/services/retrieval';
import { classifyIntent, executeStructuredQuery, assignHumanEscalation } from '@/lib/ai/intent';
import { getConversationContext, setConversationContext } from '@/lib/redis/context';
import { relaySocketEvent } from '@/lib/socket/relay';
import { sendWhatsAppMessage, logWhatsAppMessagingCost } from '@/lib/whatsapp/api';
import { rateLimiter } from '@/lib/security/rate-limiter';
import { enqueueConversationEvent } from '@/lib/redis/conversation-queue';

import { enqueueBackgroundJob } from '@/lib/jobs/worker';
import { Conversation } from '@/types';
import { logSecurityEvent } from '@/lib/security/audit';



// Webhook Verification (GET /api/whatsapp/webhook)
export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const mode = searchParams.get('hub.mode');
    const token = searchParams.get('hub.verify_token');
    const challenge = searchParams.get('hub.challenge');

    const verifyToken = process.env.WHATSAPP_VERIFY_TOKEN;
    if (!verifyToken || verifyToken.trim().length === 0 || mode !== 'subscribe' || !token) {
      logger.warn('[WhatsApp Webhook Verification Failed] Verify token missing or invalid mode.');
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const bufExpected = Buffer.from(verifyToken, 'utf8');
    const bufReceived = Buffer.from(token, 'utf8');
    if (bufExpected.length === bufReceived.length && crypto.timingSafeEqual(bufExpected, bufReceived)) {
      logger.info('[WhatsApp Webhook Verified] Successfully validated verify_token.');
      return new Response(challenge || '', { status: 200, headers: { 'Content-Type': 'text/plain' } });
    }
    logger.warn('[WhatsApp Webhook Verification Failed] Verify token mismatch.');
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  } catch (err) {
    logger.error({ err }, '[GET Webhook verification exception]');
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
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

    await relaySocketEvent(hotelId, 'pipeline', {
      conversation_id: conversation.id,
      step: 'understanding'
    });

    // ── 1. Intent Classification Bypass ──
    const intent = classifyIntent(guestMessage);
    logger.info({ intent, conversationId: conversation.id }, '[WhatsApp Webhook] Classified intent');

    if (intent !== 'general') {
      await relaySocketEvent(hotelId, 'pipeline', {
        conversation_id: conversation.id,
        step: 'knowledge_search'
      });
      
      const structuredResponse = await executeStructuredQuery(hotelId, intent, guestMessage);
      
      const savedMsg = await saveMessage(
        conversation.id,
        'ai',
        'JJ Nexus AI',
        structuredResponse,
        null,
        { intent_classified: intent, source: 'postgres_direct' }
      );

      // Update Redis/Postgres context memory for structured intent bypass
      try {
        const redisContext = await getConversationContext(conversation.id);
        redisContext.last_10_messages = redisContext.last_10_messages || [];
        redisContext.intent_history = redisContext.intent_history || [];
        redisContext.intent_history.push(intent);
        if (redisContext.intent_history.length > 5) redisContext.intent_history.shift();
        redisContext.last_10_messages.push({ sender: 'guest', text: guestMessage, timestamp: new Date().toISOString() });
        redisContext.last_10_messages.push({ sender: 'ai', text: structuredResponse, timestamp: new Date().toISOString() });
        if (redisContext.last_10_messages.length > 10) redisContext.last_10_messages.splice(0, redisContext.last_10_messages.length - 10);
        await setConversationContext(conversation.id, redisContext);
      } catch (ctxErr) {
        logger.error({ err: ctxErr }, '[WhatsApp Early Context Update Failed]');
      }

      // Send structured response over WhatsApp
      try {
        await sendWhatsAppMessage(hotelId, conversation.id, guestPhone, {
          type: 'text',
          text: structuredResponse
        }, savedMsg.id);

        const refreshedMsgRes = await db.tenantQuery(hotelId, 'SELECT * FROM messages WHERE id = $1', [savedMsg.id]);
        const finalMsg = refreshedMsgRes.rows[0] || savedMsg;

        await relaySocketEvent(hotelId, 'new_message', {
          conversation_id: conversation.id,
          message: finalMsg
        });
      } catch (sendErr: any) {
        logger.error({ err: sendErr, msgId: savedMsg.id }, '[WhatsApp Outbound Direct Intent Send Failed] Setting state to failed');
        await updateMessageDeliveryStatus(savedMsg.id, 'failed');
        const refreshedMsgRes = await db.tenantQuery(hotelId, 'SELECT * FROM messages WHERE id = $1', [savedMsg.id]);
        const finalMsg = refreshedMsgRes.rows[0] || { ...savedMsg, delivery_status: 'failed' };
        await relaySocketEvent(hotelId, 'new_message', {
          conversation_id: conversation.id,
          message: finalMsg
        });
      }

      await relaySocketEvent(hotelId, 'typing_indicator', {
        conversation_id: conversation.id,
        sender_type: 'ai',
        is_typing: false
      });

      await relaySocketEvent(hotelId, 'pipeline', {
        conversation_id: conversation.id,
        step: 'complete'
      });
      return;
    }

    // ── 2. General RAG Lookup ──
    await relaySocketEvent(hotelId, 'pipeline', {
      conversation_id: conversation.id,
      step: 'knowledge_search'
    });

    const { context: ragContext } = await getContext(hotelId, guestMessage, {
      source: 'whatsapp_webhook_ai_response',
    });

    // ── 3. General AI execution ──
    await relaySocketEvent(hotelId, 'pipeline', {
      conversation_id: conversation.id,
      step: 'generating_response'
    });

    const agentResult = await runRadhaAgent(
      { hotel, conversation, guestName },
      guestMessage,
      ragContext,
      intent
    );

    // Turn off typing indicator
    await relaySocketEvent(hotelId, 'typing_indicator', {
      conversation_id: conversation.id,
      sender_type: 'ai',
      is_typing: false
    });

    if (agentResult.text.trim()) {
      const savedMsg = agentResult.savedMessage || await saveMessage(
        conversation.id,
        'ai',
        'JJ Nexus AI',
        agentResult.text
      );

      try {
        await sendWhatsAppMessage(hotelId, conversation.id, guestPhone, {
          type: 'text',
          text: agentResult.text
        }, savedMsg.id);

        const refreshedMsgRes = await db.tenantQuery(hotelId, 'SELECT * FROM messages WHERE id = $1', [savedMsg.id]);
        const finalMsg = refreshedMsgRes.rows[0] || savedMsg;

        await relaySocketEvent(hotelId, 'new_message', {
          conversation_id: conversation.id,
          message: finalMsg
        });
      } catch (sendErr: any) {
        logger.error({ err: sendErr, msgId: savedMsg.id }, '[WhatsApp Outbound Send Failed] Setting state to failed');
        await updateMessageDeliveryStatus(savedMsg.id, 'failed');
        const refreshedMsgRes = await db.tenantQuery(hotelId, 'SELECT * FROM messages WHERE id = $1', [savedMsg.id]);
        const finalMsg = refreshedMsgRes.rows[0] || { ...savedMsg, delivery_status: 'failed' };
        await relaySocketEvent(hotelId, 'new_message', {
          conversation_id: conversation.id,
          message: finalMsg
        });
      }
    }

    // ── 4. Handle automated tool triggers ──
    if (agentResult.toolCalls && agentResult.toolCalls.length > 0) {
      await relaySocketEvent(hotelId, 'pipeline', {
        conversation_id: conversation.id,
        step: 'calling_tools'
      });

      const { executeAITool } = await import('@/lib/ai/tool-executor');
      const READONLY_TOOLS = new Set(['check_room_availability', 'query_room_allocations']);
      const readonlyResults: ToolTurnResult[] = [];

      for (const tc of agentResult.toolCalls) {
        const toolResult = await executeAITool(hotelId, conversation.id, tc.name, tc.arguments);

        if (READONLY_TOOLS.has(tc.name)) {
          readonlyResults.push({
            name: tc.name,
            arguments: tc.arguments,
            success: toolResult.success,
            result: toolResult.result,
            error: toolResult.error
          });
          continue;
        }

        if (toolResult.success && toolResult.result) {
          if (tc.name === 'create_reservation') {
            const replyText = `✅ Booking Confirmed! Reference: ${toolResult.result.booking_reference}. Room: ${toolResult.result.room_number}. Total: ₹${toolResult.result.total_amount}.`;
            const savedMsg = await saveMessage(conversation.id, 'ai', 'JJ Nexus AI', replyText, null, { tool_executed: 'create_reservation' });
            try {
              await sendWhatsAppMessage(hotelId, conversation.id, guestPhone, {
                type: 'text',
                text: replyText
              }, savedMsg.id);
              const refreshedMsgRes = await db.tenantQuery(hotelId, 'SELECT * FROM messages WHERE id = $1', [savedMsg.id]);
              const finalMsg = refreshedMsgRes.rows[0] || savedMsg;
              await relaySocketEvent(hotelId, 'new_message', {
                conversation_id: conversation.id,
                message: finalMsg
              });
            } catch (sendErr: any) {
              logger.error({ err: sendErr, msgId: savedMsg.id }, '[WhatsApp Outbound Tool Create Reservation Send Failed] Setting state to failed');
              await updateMessageDeliveryStatus(savedMsg.id, 'failed');
              const refreshedMsgRes = await db.tenantQuery(hotelId, 'SELECT * FROM messages WHERE id = $1', [savedMsg.id]);
              const finalMsg = refreshedMsgRes.rows[0] || { ...savedMsg, delivery_status: 'failed' };
              await relaySocketEvent(hotelId, 'new_message', {
                conversation_id: conversation.id,
                message: finalMsg
              });
            }
          } else if (tc.name === 'cancel_booking') {
            const replyText = `❌ Booking cancelled successfully. Reference: ${toolResult.result.booking_reference}.`;
            const savedMsg = await saveMessage(conversation.id, 'ai', 'JJ Nexus AI', replyText, null, { tool_executed: 'cancel_booking' });
            try {
              await sendWhatsAppMessage(hotelId, conversation.id, guestPhone, {
                type: 'text',
                text: replyText
              }, savedMsg.id);
              const refreshedMsgRes = await db.tenantQuery(hotelId, 'SELECT * FROM messages WHERE id = $1', [savedMsg.id]);
              const finalMsg = refreshedMsgRes.rows[0] || savedMsg;
              await relaySocketEvent(hotelId, 'new_message', {
                conversation_id: conversation.id,
                message: finalMsg
              });
            } catch (sendErr: any) {
              logger.error({ err: sendErr, msgId: savedMsg.id }, '[WhatsApp Outbound Tool Cancel Booking Send Failed] Setting state to failed');
              await updateMessageDeliveryStatus(savedMsg.id, 'failed');
              const refreshedMsgRes = await db.tenantQuery(hotelId, 'SELECT * FROM messages WHERE id = $1', [savedMsg.id]);
              const finalMsg = refreshedMsgRes.rows[0] || { ...savedMsg, delivery_status: 'failed' };
              await relaySocketEvent(hotelId, 'new_message', {
                conversation_id: conversation.id,
                message: finalMsg
              });
            }
          }
        }
      }

      // ── Bounded 2nd LLM turn: turn read-only tool data into a guest reply ──
      if (readonlyResults.length > 0) {
        await relaySocketEvent(hotelId, 'pipeline', {
          conversation_id: conversation.id,
          step: 'generating_response'
        });
        const synthesis = await synthesizeToolResults(
          { hotel, conversation, guestName },
          guestMessage,
          ragContext,
          readonlyResults
        );
        if (synthesis.text.trim()) {
          const savedMsg = synthesis.savedMessage || await saveMessage(
            conversation.id,
            'ai',
            'JJ Nexus AI',
            synthesis.text
          );
          try {
            await sendWhatsAppMessage(hotelId, conversation.id, guestPhone, {
              type: 'text',
              text: synthesis.text
            }, savedMsg.id);
            const refreshedMsgRes = await db.tenantQuery(hotelId, 'SELECT * FROM messages WHERE id = $1', [savedMsg.id]);
            const finalMsg = refreshedMsgRes.rows[0] || savedMsg;
            await relaySocketEvent(hotelId, 'new_message', {
              conversation_id: conversation.id,
              message: finalMsg
            });
          } catch (sendErr: any) {
            logger.error({ err: sendErr, msgId: savedMsg.id }, '[WhatsApp Outbound Tool Synthesis Send Failed] Setting state to failed');
            await updateMessageDeliveryStatus(savedMsg.id, 'failed');
            const refreshedMsgRes = await db.tenantQuery(hotelId, 'SELECT * FROM messages WHERE id = $1', [savedMsg.id]);
            const finalMsg = refreshedMsgRes.rows[0] || { ...savedMsg, delivery_status: 'failed' };
            await relaySocketEvent(hotelId, 'new_message', {
              conversation_id: conversation.id,
              message: finalMsg
            });
          }
        }
      }
    }

    await relaySocketEvent(hotelId, 'pipeline', {
      conversation_id: conversation.id,
      step: 'complete'
    });

  } catch (err) {
    logger.error({ err, hotelId, conversationId: conversation.id }, '[WhatsApp Background AI processing failed]');
    await relaySocketEvent(hotelId, 'typing_indicator', {
      conversation_id: conversation.id,
      sender_type: 'ai',
      is_typing: false
    });

    // ── 5. Honest failure handling & handoff escalation ──
    try {
      const assignedStaffId = await assignHumanEscalation(hotelId, conversation.id);
      const fallbackMsg = "I'm having a little trouble processing that right now. I've alerted our hotel team, and a staff member will assist you shortly.";
      const savedMsg = await saveMessage(
        conversation.id,
        'ai',
        'JJ Nexus AI',
        fallbackMsg,
        null,
        { fallback: true, error: true, source: 'ai_failure_fallback' }
      );

      try {
        await sendWhatsAppMessage(hotelId, conversation.id, guestPhone, {
          type: 'text',
          text: fallbackMsg
        }, savedMsg.id);
      } catch (sendErr) {
        logger.error({ err: sendErr }, '[WhatsApp Outbound Fallback Send Failed]');
      }

      await relaySocketEvent(hotelId, 'new_message', {
        conversation_id: conversation.id,
        message: savedMsg
      });
      await relaySocketEvent(hotelId, 'takeover', {
        conversation_id: conversation.id,
        responder_mode: 'human',
        assigned_staff_id: assignedStaffId
      });
      await relaySocketEvent(hotelId, 'escalation', {
        conversation_id: conversation.id,
        reason: 'AI processing failure on WhatsApp',
        guest_name: guestName
      });
    } catch (escErr) {
      logger.error({ err: escErr }, '[WhatsApp Background AI escalation failure]');
    }

    await relaySocketEvent(hotelId, 'pipeline', {
      conversation_id: conversation.id,
      step: 'error'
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
    // Do NOT log the raw payload — it contains guest PII (phone numbers,
    // profile names, message bodies). Log only non-PII envelope metadata.
    logger.info({
      object: payload?.object,
      entryCount: Array.isArray(payload?.entry) ? payload.entry.length : 0,
    }, '[WhatsApp Webhook Received POST Payload]');

    // 2. HMAC-SHA256 Webhook Signature Verification
    const signature = req.headers.get('x-hub-signature-256');
    const appSecret = process.env.WHATSAPP_APP_SECRET;
    const isDevMode = process.env.WHATSAPP_DEV_MODE === 'true' && process.env.NODE_ENV !== 'production';

    if (!isDevMode || signature) {
      if (!signature || !appSecret || appSecret.trim().length === 0) {
        logSecurityEvent(null, null, 'invalid_webhook_signature', 'high', clientIp, {
          reason: 'Missing signature header or app secret key configuration.'
        });
        return NextResponse.json({ error: 'Unauthorized signature missing.' }, { status: 401 });
      }

      const hmac = crypto.createHmac('sha256', appSecret);
      const digest = 'sha256=' + hmac.update(rawBody).digest('hex');

      if (signature.length !== digest.length) {
        logSecurityEvent(null, null, 'invalid_webhook_signature', 'critical', clientIp, {
          reason: 'HMAC signature length mismatch.'
        });
        return NextResponse.json({ error: 'Forbidden. Invalid signature.' }, { status: 403 });
      }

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
      } catch {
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

      // Find message by message_uuid or idempotency_key matching Meta's message ID using security definer
      const findMsgRes = await db.query(
        'SELECT id, conversation_id, hotel_id FROM get_message_by_uuid($1)',
        [messageId]
      );

      if (findMsgRes.rowCount && findMsgRes.rowCount > 0) {
        const msgId = findMsgRes.rows[0].id;
        const convId = findMsgRes.rows[0].conversation_id;
        const hotelId = findMsgRes.rows[0].hotel_id;

        if (hotelId) {
          // Replay Protection Check for Status Callback (Atomic INSERT ON CONFLICT DO NOTHING)
          const replayRes = await db.tenantQuery(
            hotelId,
            'INSERT INTO whatsapp_webhook_replay (webhook_message_id, hotel_id) VALUES ($1, $2) ON CONFLICT (webhook_message_id) DO NOTHING RETURNING webhook_message_id',
            [messageId, hotelId]
          );
          if (replayRes.rowCount === 0) {
            logger.info({ messageId }, '[WhatsApp Replay Protection] Status callback duplicate bypassed atomically');
            return NextResponse.json({ success: true, message: 'Status callback duplicate bypassed.' });
          }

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
      const metadataPhoneId = value.metadata?.phone_number_id;
      if (!metadataPhoneId) {
        logger.warn('[WhatsApp Webhook] Rejecting request: missing phone_number_id');
        return NextResponse.json({ error: 'Bad Request: missing phone_number_id' }, { status: 400 });
      }

      // Resolve using security definer to bypass RLS on initial lookup
      const accountResult = await db.query(
        'SELECT get_whatsapp_account_hotel_id($1) as hotel_id',
        [metadataPhoneId]
      );
      const hotelId = accountResult.rows[0]?.hotel_id;

      if (!hotelId) {
        logger.warn(`[WhatsApp Webhook] Rejecting request: unknown or inactive phone_number_id: ${metadataPhoneId}`);
        return NextResponse.json({ error: 'Forbidden: unknown or inactive phone_number_id' }, { status: 403 });
      }

      // Replay Protection Check for Inbound Guest Message (Atomic INSERT ON CONFLICT DO NOTHING)
      const replayRes = await db.tenantQuery(
        hotelId,
        'INSERT INTO whatsapp_webhook_replay (webhook_message_id, hotel_id) VALUES ($1, $2) ON CONFLICT (webhook_message_id) DO NOTHING RETURNING webhook_message_id',
        [messageId, hotelId]
      );
      if (replayRes.rowCount === 0) {
        logger.info({ messageId }, '[WhatsApp Replay Protection] Inbound message duplicate bypassed atomically');
        return NextResponse.json({ success: true, message: 'Duplicate message bypassed.' });
      }


      // 3. Resolve Guest and Conversation
      const guestQuery = `
        SELECT id, hotel_id, name, email, phone, created_at
        FROM guests
        WHERE hotel_id = $1 AND phone = $2
      `;
      let guestRes = await db.tenantQuery(hotelId, guestQuery, [hotelId, phone]);
      let guestId: string;

      if (guestRes.rowCount === 0) {
        const createRes = await db.tenantQuery(
          hotelId,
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
      let convRes = await db.tenantQuery(hotelId, convQuery, [hotelId, guestId]);
      let conversation: Conversation;
      let isNewConv = false;

      if (convRes.rowCount === 0) {
        isNewConv = true;
        const createConv = await db.tenantQuery(
          hotelId,
          "INSERT INTO conversations (hotel_id, guest_id, platform, status, responder_mode, last_guest_message_at) VALUES ($1, $2, 'whatsapp', 'new', 'ai', CURRENT_TIMESTAMP) RETURNING *",
          [hotelId, guestId]
        );
        conversation = createConv.rows[0];

        // Start SLA tracking for the new conversation (non-fatal — must never
        // block inbound message handling or response delivery).
        try {
          const { ensureConversationSLA } = await import('@/lib/automation/sla-manager');
          await ensureConversationSLA(hotelId, conversation.id);
        } catch (slaErr: any) {
          console.error('[WhatsApp Webhook] SLA tracking failed (non-fatal):', slaErr?.message);
        }
      } else {
        conversation = convRes.rows[0];
        // Update 24h conversation window tracker timestamp
        await db.tenantQuery(
          hotelId,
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

      // 5b. Redundant backup of the conversation event (Redis-primary, PG-fallback).
      // Ensures inbound messages survive a Redis outage and can be replayed.
      enqueueConversationEvent({
        hotelId,
        conversationId: conversation.id,
        type: 'guest_message',
        payload: {
          messageId: savedMsg.id,
          guestName,
          phone,
          text: messageText,
          wabaType: type,
        },
        createdAt: Date.now(),
      }).catch((err) => {
        logger.error({ err, conversationId: conversation.id }, '[Webhook] Redundant event enqueue failed');
      });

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
