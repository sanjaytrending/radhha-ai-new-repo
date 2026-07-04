import { NextResponse } from 'next/server';
import { db } from '@/lib/db/client';
import {
  saveMessage,
  getHotelConfig,
  updateConversationStatus
} from '@/lib/db';
import { runRadhaAgent, synthesizeToolResults, ToolTurnResult } from '@/lib/ai/agent';
import { generateEmbedding } from '@/lib/rag/embed';
import { relaySocketEvent } from '@/lib/socket/relay';
import { Guest, Conversation } from '@/types';
import { rateLimiter } from '@/lib/security/rate-limiter';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { logSecurityEvent } from '@/lib/security/audit';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { classifyIntent, executeStructuredQuery, isLowConfidence, assignHumanEscalation, RAG_RETRIEVAL_FLOOR } from '@/lib/ai/intent';
import { getConversationContext, setConversationContext } from '@/lib/redis/context';

const uuidRegex = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

const messageSchema = z.object({
  hotel_id: z.string().regex(uuidRegex, { message: 'hotel_id must be a valid UUID' }),
  guest_id: z.string().regex(uuidRegex).optional().nullable(),
  conversation_id: z.string().regex(uuidRegex).optional().nullable(),
  guest_name: z.string().optional().nullable(),
  message: z.string().min(1, { message: 'message cannot be empty' }),
  message_uuid: z.string().regex(uuidRegex).optional().nullable(),
  idempotency_key: z.string().optional().nullable(),
  sender_type: z.enum(['guest', 'staff', 'ai']).optional(),
  sender_name: z.string().optional(),
  is_ai_console: z.boolean().optional(),
});


// RAG Vector search context lookup helper with score tracking
async function retrieveRAGContext(
  hotelId: string,
  query: string,
  provider: 'openai' | 'gemini' | 'xai' | 'groq' | 'grok'
): Promise<{ context: string; highestScore: number }> {
  try {
    let embedProvider: 'openai' | 'gemini' = 'gemini';
    if (provider === 'openai') {
      embedProvider = 'openai';
    } else if (provider === 'xai' || provider === 'groq' || provider === 'grok') {
      embedProvider = process.env.GEMINI_API_KEY ? 'gemini' : 'openai';
    }
    const embedModel = embedProvider === 'openai' ? 'text-embedding-3-small' : 'gemini-embedding-001';
    const apiKey = embedProvider === 'openai' ? process.env.OPENAI_API_KEY : process.env.GEMINI_API_KEY;
    if (!apiKey) return { context: '', highestScore: 0 };

    const embedRes = await generateEmbedding(embedProvider, embedModel, apiKey, query);

    const searchQuery = `
      SELECT e.content, (1 - (e.embedding <=> $1::vector)) AS score
      FROM embeddings e
      JOIN knowledge_documents d ON e.document_id = d.id
      WHERE e.hotel_id = $2
        AND d.is_active = TRUE
        AND (1 - (e.embedding <=> $1::vector)) >= $3
      ORDER BY (e.source_type = 'correction') DESC, score DESC
      LIMIT 3
    `;
    const searchRes = await db.tenantQuery(hotelId, searchQuery, [JSON.stringify(embedRes.embedding), hotelId, RAG_RETRIEVAL_FLOOR]);
    const context = searchRes.rows.map(r => r.content).join('\n\n');
    const highestScore = searchRes.rows[0]?.score || 0;
    return { context, highestScore };
  } catch (err) {
    console.error('[RAG Context Retrieval Failed]:', err);
    return { context: '', highestScore: 0 };
  }
}

async function processAIResponseInBackground(
  hotelId: string,
  guestName: string,
  guestMessage: string,
  conversation: Conversation
) {
  try {
    const hotel = await getHotelConfig(hotelId);
    if (!hotel) return;

    await relaySocketEvent(hotelId, 'typing_indicator', {
      conversation_id: conversation.id,
      sender_type: 'ai',
      is_typing: true
    });

    await relaySocketEvent(hotelId, 'pipeline', {
      conversation_id: conversation.id,
      step: 'understanding'
    });

    // ── 1. Intent Classification ──
    const intent = classifyIntent(guestMessage);
    console.log(`[AI-TRACE] Classified intent: ${intent}`);

    if (intent !== 'general') {
      // Direct Postgres lookup to bypass LLM hallucinations
      await relaySocketEvent(hotelId, 'pipeline', {
        conversation_id: conversation.id,
        step: 'knowledge_search'
      });
      
      const structuredResponse = await executeStructuredQuery(hotelId, intent, guestMessage);
      
      const savedMsg = await saveMessage(
        conversation.id,
        'ai',
        'Radha AI',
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
        console.error('[Early Context Update Failed]:', ctxErr);
      }

      await relaySocketEvent(hotelId, 'typing_indicator', {
        conversation_id: conversation.id,
        sender_type: 'ai',
        is_typing: false
      });

      await relaySocketEvent(hotelId, 'new_message', {
        conversation_id: conversation.id,
        message: savedMsg
      });

      await relaySocketEvent(hotelId, 'pipeline', {
        conversation_id: conversation.id,
        step: 'complete'
      });
      return;
    }

    // ── 2. General RAG Lookup & Low-Confidence Checks ──
    const provider = hotel.model_config.provider;

    await relaySocketEvent(hotelId, 'pipeline', {
      conversation_id: conversation.id,
      step: 'knowledge_search'
    });
    
    console.log('[AI-TRACE] [STEP 10] Knowledge retrieval executed');
    const { context: ragContext, highestScore } = await retrieveRAGContext(hotelId, guestMessage, provider);
    console.log(`[AI-TRACE] RAG highest match score: ${highestScore}`);

    if (isLowConfidence(highestScore)) {
      console.log(`[AI-TRACE] Low confidence detected (${highestScore} < 0.75). Triggering human escalation.`);
      
      // Assign human, update responder mode to human, set status to waiting_for_guest
      const assignedStaffId = await assignHumanEscalation(hotelId, conversation.id);
      
      const lowConfidenceMsg = "I'm not completely confident about this request. I've assigned it to a hotel staff member.";
      const savedMsg = await saveMessage(
        conversation.id,
        'ai',
        'Radha AI',
        lowConfidenceMsg,
        null,
        { low_confidence: true, highest_score: highestScore }
      );

      // Update Redis/Postgres context memory for low-confidence escalation
      try {
        const redisContext = await getConversationContext(conversation.id);
        redisContext.last_10_messages = redisContext.last_10_messages || [];
        redisContext.intent_history = redisContext.intent_history || [];
        redisContext.intent_history.push('general');
        if (redisContext.intent_history.length > 5) redisContext.intent_history.shift();
        redisContext.last_10_messages.push({ sender: 'guest', text: guestMessage, timestamp: new Date().toISOString() });
        redisContext.last_10_messages.push({ sender: 'ai', text: lowConfidenceMsg, timestamp: new Date().toISOString() });
        if (redisContext.last_10_messages.length > 10) redisContext.last_10_messages.splice(0, redisContext.last_10_messages.length - 10);
        await setConversationContext(conversation.id, redisContext);
      } catch (ctxErr) {
        console.error('[Early Context Update Failed]:', ctxErr);
      }

      await relaySocketEvent(hotelId, 'typing_indicator', {
        conversation_id: conversation.id,
        sender_type: 'ai',
        is_typing: false
      });

      // Broadcast takeover and new message events
      await relaySocketEvent(hotelId, 'takeover', {
        conversation_id: conversation.id,
        responder_mode: 'human',
        assigned_staff_id: assignedStaffId
      });

      await relaySocketEvent(hotelId, 'new_message', {
        conversation_id: conversation.id,
        message: savedMsg
      });

      await relaySocketEvent(hotelId, 'pipeline', {
        conversation_id: conversation.id,
        step: 'complete'
      });
      return;
    }

    // ── 3. High Confidence General AI execution ──
    await relaySocketEvent(hotelId, 'pipeline', {
      conversation_id: conversation.id,
      step: 'generating_response'
    });
    
    const agentResult = await runRadhaAgent(
      { hotel, conversation, guestName },
      guestMessage,
      ragContext,
      intent // reuse the classification already computed above (Item 5a — no double classify)
    );

    await relaySocketEvent(hotelId, 'typing_indicator', {
      conversation_id: conversation.id,
      sender_type: 'ai',
      is_typing: false
    });

    if (agentResult.text.trim() && agentResult.savedMessage) {
      console.log('[AI-TRACE] [STEP 17] WebSocket event emitted: new_message');
      await relaySocketEvent(hotelId, 'new_message', {
        conversation_id: conversation.id,
        message: agentResult.savedMessage
      });
    }

    if (agentResult.toolCalls && agentResult.toolCalls.length > 0) {
      await relaySocketEvent(hotelId, 'pipeline', {
        conversation_id: conversation.id,
        step: 'calling_tools'
      });
      const { executeAITool } = await import('@/lib/ai/tool-executor');

      // Read-only informational tools whose results must be fed back to a
      // bounded 2nd LLM turn so the guest gets a natural-language answer.
      // (send_room_photos / escalate_to_human self-emit their own messages;
      //  create_reservation / cancel_booking keep their dedicated reply path.)
      const READONLY_TOOLS = new Set(['check_room_availability', 'query_room_allocations']);
      const readonlyResults: ToolTurnResult[] = [];

      for (const tc of agentResult.toolCalls) {
        const toolResult = await executeAITool(hotelId, conversation.id, tc.name, tc.arguments);

        if (READONLY_TOOLS.has(tc.name)) {
          // Collect for synthesis even on failure so the model can apologize gracefully.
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
            const savedMsg = await saveMessage(conversation.id, 'ai', 'Radha AI', replyText, null, { tool_executed: 'create_reservation' });
            await relaySocketEvent(hotelId, 'new_message', {
              conversation_id: conversation.id,
              message: savedMsg
            });
          } else if (tc.name === 'cancel_booking') {
            const replyText = `❌ Booking cancelled successfully. Reference: ${toolResult.result.booking_reference}.`;
            const savedMsg = await saveMessage(conversation.id, 'ai', 'Radha AI', replyText, null, { tool_executed: 'cancel_booking' });
            await relaySocketEvent(hotelId, 'new_message', {
              conversation_id: conversation.id,
              message: savedMsg
            });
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
        if (synthesis.text.trim() && synthesis.savedMessage) {
          await relaySocketEvent(hotelId, 'new_message', {
            conversation_id: conversation.id,
            message: synthesis.savedMessage
          });
        }
      }
    }

    await relaySocketEvent(hotelId, 'pipeline', {
      conversation_id: conversation.id,
      step: 'complete'
    });
  } catch (err) {
    console.error('[Background AI processing failure]:', err);
    await relaySocketEvent(hotelId, 'typing_indicator', {
      conversation_id: conversation.id,
      sender_type: 'ai',
      is_typing: false
    });

    // ── Honest failure handling (Item 3b) ──
    // Never leave the guest with silence. Persist a user-facing fallback,
    // escalate to a human, and emit takeover/escalation so the dashboard reacts.
    try {
      const assignedStaffId = await assignHumanEscalation(hotelId, conversation.id);
      const fallbackMsg = "I'm having a little trouble processing that right now. I've alerted our hotel team, and a staff member will assist you shortly.";
      const savedMsg = await saveMessage(
        conversation.id,
        'ai',
        'Radha AI',
        fallbackMsg,
        null,
        { fallback: true, error: true, source: 'ai_failure_fallback' }
      );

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
        reason: 'AI processing failure',
        guest_name: guestName
      });
    } catch (escErr) {
      console.error('[Background AI escalation failure]:', escErr);
    }

    await relaySocketEvent(hotelId, 'pipeline', {
      conversation_id: conversation.id,
      step: 'error'
    });
  }
}

export async function POST(req: Request) {
  try {
    console.log('[AI-TRACE] [STEP 5] API Route reached: POST /api/chat/message');
    const ip = req.headers.get('x-forwarded-for') || '127.0.0.1';
    const body = await req.json().catch(() => ({}));

    // Zod validation
    const validation = messageSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json({ error: 'Validation failed', details: validation.error.flatten().fieldErrors }, { status: 400 });
    }

    const {
      hotel_id,
      guest_id,
      conversation_id,
      guest_name,
      message,
      message_uuid,
      idempotency_key,
      sender_name,
      is_ai_console
    } = validation.data;

    // 1. Check for authenticated NextAuth staff session
    const session = await getServerSession(authOptions);
    const isStaff = !!(session && session.user);
    if (isStaff) {
      console.log('[AI-TRACE] [STEP 6] Authentication verified: Staff Session Found');
    } else {
      console.log('[AI-TRACE] [STEP 6] Authentication check: Guest Context');
    }
    const staffHotelId = isStaff ? (session?.user as any)?.hotel_id : null;

    if (isStaff && staffHotelId !== hotel_id) {
      logSecurityEvent(
        hotel_id,
        (session?.user as any)?.id,
        'permission_denial',
        'critical',
        ip,
        {
          reason: 'BOLA staff hotel_id mismatch',
          attempted_hotel_id: hotel_id,
          actual_hotel_id: staffHotelId
        }
      );
      return NextResponse.json({ error: 'Forbidden: Hotel access violation' }, { status: 403 });
    }

    // 2. IP and Conversation rate limiting
    const ipLimit = await rateLimiter.isRateLimited(`chat_ip:${ip}`, 10, 60, hotel_id);
    if (ipLimit.limited) {
      return NextResponse.json({ error: 'Too Many Requests' }, { status: 429 });
    }

    if (conversation_id) {
      const convLimit = await rateLimiter.isRateLimited(`chat_conv:${conversation_id}`, 30, 60, hotel_id);
      if (convLimit.limited) {
        return NextResponse.json({ error: 'Too Many Requests' }, { status: 429 });
      }
    }

    const jwtSecret = process.env.JWT_SECRET;
    if (!jwtSecret) {
      return NextResponse.json({ error: 'Internal Server Configuration Error' }, { status: 500 });
    }

    // Determine final sender info
    let finalSenderType: 'guest' | 'staff' | 'ai' = 'guest';
    let finalSenderName = 'Guest';

    if (isStaff) {
      finalSenderType = 'staff';
      finalSenderName = sender_name || session?.user?.name || 'Staff';
    } else {
      if (!guest_name) {
        return NextResponse.json({ error: 'guest_name is required' }, { status: 400 });
      }
      finalSenderName = guest_name;
    }

    // 3. Resolve or Verify Conversation Context
    let conversation: Conversation;
    let guest: Guest;
    let isNewConversation = false;

    if (conversation_id) {
      // For guest users, verify guest_token to ensure tenant security
      if (!isStaff) {
        let guestToken = body.guest_token;
        if (!guestToken) {
          const authHeader = req.headers.get('authorization');
          if (authHeader && authHeader.startsWith('Bearer ')) {
            guestToken = authHeader.substring(7);
          }
        }

        if (!guestToken) {
          return NextResponse.json({ error: 'Unauthorized: Guest token is required for existing conversations' }, { status: 401 });
        }

        try {
          const decoded = jwt.verify(guestToken, jwtSecret) as {
            conversation_id?: string;
            hotel_id?: string;
            role?: string;
          };

          if (decoded.role !== 'guest' || decoded.conversation_id !== conversation_id) {
            return NextResponse.json({ error: 'Forbidden: Invalid guest token scope' }, { status: 403 });
          }
        } catch {
          return NextResponse.json({ error: 'Unauthorized: Invalid or expired guest token' }, { status: 401 });
        }
      }

      // Fetch conversation from database and check hotel boundary
      const convRes = await db.tenantQuery(hotel_id, 'SELECT * FROM conversations WHERE id = $1', [conversation_id]);
      if (convRes.rowCount === 0) {
        return NextResponse.json({ error: 'Conversation not found' }, { status: 404 });
      }

      conversation = convRes.rows[0];
      if (conversation.hotel_id !== hotel_id) {
        logSecurityEvent(
          hotel_id,
          null,
          'permission_denial',
          'critical',
          ip,
          {
            reason: 'BOLA conversation hotel_id mismatch',
            conversation_id,
            attempted_hotel_id: hotel_id,
            actual_hotel_id: conversation.hotel_id
          }
        );
        return NextResponse.json({ error: 'Forbidden: hotel_id mismatch.' }, { status: 403 });
      }

      // Fetch guest record
      const guestRes = await db.tenantQuery(hotel_id, 'SELECT * FROM guests WHERE id = $1 AND hotel_id = $2', [conversation.guest_id, hotel_id]);
      if (guestRes.rowCount === 0) {
        return NextResponse.json({ error: 'Guest not found' }, { status: 404 });
      }
      guest = guestRes.rows[0];
    } else {
      if (isStaff) {
        return NextResponse.json({ error: 'Bad Request: Staff members cannot create new guest webchats directly' }, { status: 400 });
      }

      // 4. New conversation creation flow
      isNewConversation = true;

      if (guest_id) {
        const guestRes = await db.tenantQuery(hotel_id, 'SELECT * FROM guests WHERE id = $1 AND hotel_id = $2', [guest_id, hotel_id]);
        if (guestRes.rowCount === 0) {
          return NextResponse.json({ error: 'Guest not found' }, { status: 404 });
        }
        guest = guestRes.rows[0];
      } else {
        const createRes = await db.tenantQuery(
          hotel_id,
          'INSERT INTO guests (hotel_id, name) VALUES ($1, $2) RETURNING *',
          [hotel_id, finalSenderName]
        );
        guest = createRes.rows[0];
      }

      console.log('[AI-TRACE] [STEP 7] Conversation loading/creating: New Conversation');
      const createRes = await db.tenantQuery(
        hotel_id,
        "INSERT INTO conversations (hotel_id, guest_id, platform, status, responder_mode) VALUES ($1, $2, 'webchat', 'new', 'ai') RETURNING *",
        [hotel_id, guest.id]
      );
      conversation = createRes.rows[0];
    }

    if (!isNewConversation) {
      console.log('[AI-TRACE] [STEP 7] Conversation loaded:', conversation_id);
    }

    // 5. Save Message
    const savedMsg = await saveMessage(
      conversation.id,
      finalSenderType,
      finalSenderName,
      message,
      null,
      {},
      'sent',
      message_uuid || null,
      idempotency_key || null
    );

    if (finalSenderType === 'staff') {
      await updateConversationStatus(conversation.id, 'waiting_for_guest');
    } else {
      if (conversation.responder_mode === 'ai') {
        await updateConversationStatus(conversation.id, 'ai_handling');
      } else {
        await updateConversationStatus(conversation.id, 'waiting_for_staff');
      }
    }

    // 6. Broadcast new message event
    await relaySocketEvent(hotel_id, 'new_message', {
      conversation_id: conversation.id,
      message: savedMsg
    });

    if (isNewConversation) {
      await relaySocketEvent(hotel_id, 'new_conversation', {
        conversation_id: conversation.id,
        guest_name: finalSenderName
      });
    }

    // 7. Spawn background AI response processing thread for guest messages
    const updatedConversation = {
      ...conversation,
      status: conversation.responder_mode === 'ai' ? 'ai_handling' : 'waiting_for_staff'
    } as Conversation;

    if ((finalSenderType === 'guest' || is_ai_console) && conversation.responder_mode === 'ai') {
      processAIResponseInBackground(hotel_id, finalSenderName, message, updatedConversation);
    }

    // 8. Generate a new guest token if it was a new conversation
    let guestToken = null;
    if (isNewConversation) {
      guestToken = jwt.sign(
        {
          sub: `guest_${conversation.id}`,
          conversation_id: conversation.id,
          hotel_id: hotel_id,
          role: 'guest'
        },
        jwtSecret,
        { expiresIn: '15m' }
      );
    }

    return NextResponse.json({
      success: true,
      message: savedMsg,
      conversation_id: conversation.id,
      ...(guestToken ? { guest_token: guestToken } : {})
    });

  } catch (error) {
    console.error('[POST Message Inbound API Error]:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Internal Server Error' },
      { status: 500 }
    );
  }
}
