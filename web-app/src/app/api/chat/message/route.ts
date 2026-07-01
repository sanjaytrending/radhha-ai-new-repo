import { NextResponse } from 'next/server';
import { db } from '@/lib/db/client';
import {
  saveMessage,
  getHotelConfig,
  updateConversationStatus
} from '@/lib/db';
import { runRadhaAgent } from '@/lib/ai/agent';
import { generateEmbedding } from '@/lib/rag/embed';
import { relaySocketEvent } from '@/lib/socket/relay';
import { Guest, Conversation } from '@/types';
import { rateLimiter } from '@/lib/security/rate-limiter';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { logSecurityEvent } from '@/lib/security/audit';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';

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


// RAG Vector search context lookup helper
async function retrieveRAGContext(hotelId: string, query: string, provider: 'openai' | 'gemini' | 'xai' | 'groq' | 'grok'): Promise<string> {
  try {
    let embedProvider: 'openai' | 'gemini' = 'gemini';
    if (provider === 'openai') {
      embedProvider = 'openai';
    } else if (provider === 'xai' || provider === 'groq' || provider === 'grok') {
      embedProvider = process.env.GEMINI_API_KEY ? 'gemini' : 'openai';
    }
    const embedModel = embedProvider === 'openai' ? 'text-embedding-3-small' : 'text-embedding-004';
    const apiKey = embedProvider === 'openai' ? process.env.OPENAI_API_KEY : process.env.GEMINI_API_KEY;
    if (!apiKey) return '';

    const embedRes = await generateEmbedding(embedProvider, embedModel, apiKey, query);

    const searchQuery = `
      SELECT e.content, (1 - (e.embedding <=> $1::vector)) AS score
      FROM embeddings e
      JOIN knowledge_documents d ON e.document_id = d.id
      WHERE e.hotel_id = $2 
        AND d.is_active = TRUE
        AND (1 - (e.embedding <=> $1::vector)) >= 0.65
      ORDER BY (e.source_type = 'correction') DESC, score DESC
      LIMIT 3
    `;
    const searchRes = await db.tenantQuery(hotelId, searchQuery, [JSON.stringify(embedRes.embedding), hotelId]);
    return searchRes.rows.map(r => r.content).join('\n\n');
  } catch (err) {
    console.error('[RAG Context Retrieval Failed]:', err);
    return '';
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

    const provider = hotel.model_config.provider;

    await relaySocketEvent(hotelId, 'pipeline', {
      conversation_id: conversation.id,
      step: 'knowledge_search'
    });
    console.log('[AI-TRACE] [STEP 10] Knowledge retrieval executed');
    const ragContext = await retrieveRAGContext(hotelId, guestMessage, provider);

    await relaySocketEvent(hotelId, 'pipeline', {
      conversation_id: conversation.id,
      step: 'generating_response'
    });
    const agentResult = await runRadhaAgent(
      { hotel, conversation, guestName },
      guestMessage,
      ragContext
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
      for (const tc of agentResult.toolCalls) {
        const toolResult = await executeAITool(hotelId, conversation.id, tc.name, tc.arguments);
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
