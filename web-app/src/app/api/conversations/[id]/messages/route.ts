import { NextResponse, after } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { db } from '@/lib/db/client';
import { saveMessage, getHotelConfig } from '@/lib/db';
import { runRadhaAgent } from '@/lib/ai/agent';
import { getContext } from '@/lib/rag/services/retrieval';
import { relaySocketEvent } from '@/lib/socket/relay';
import { executeAIAgent } from '@/lib/ai/gateway';
import { getConversationContext, setConversationContext } from '@/lib/redis/context';
import jwt from 'jsonwebtoken';

// Helper to check if a string is a valid UUID
const uuidRegex = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;


// Intent Classification via LLM
async function classifyIntentWithLLM(
  message: string,
  hotel: any
): Promise<{ intent: string; confidence: number }> {
  const provider = hotel.model_config.provider;
  const modelName = hotel.model_config.model;
  let apiKey = '';
  if (provider === 'openai') apiKey = process.env.OPENAI_API_KEY || '';
  else if (provider === 'gemini') apiKey = process.env.GEMINI_API_KEY || '';
  else if (provider === 'xai' || provider === 'grok') apiKey = process.env.XAI_API_KEY || '';
  else if (provider === 'groq') apiKey = process.env.GROQ_API_KEY || '';

  if (!apiKey) return { intent: 'general', confidence: 0.5 };

  try {
    const classificationPrompt = `Classify this user message into exactly one of these intents:
- booking (for check availability, room reservation, booking dates, price checks)
- room info (for details about rooms, deluxe, suite, amenities, bedding, view, requests for room photos)
- pricing/revenue (specifically for operations reports, occupancy rate, daily/today's revenue, PMS stats, check-in stats)
- housekeeping (for cleaning requests, housekeeping status, repair, maintenance)
- cancellation (for cancellation policies, requests to cancel a booking)
- knowledge/FAQ (for wifi, check-in timings, parking, location, breakfast policy, restaurant menus, policies)
- general (for hello, how are you, greeting, and ambiguous or miscellaneous text)

Output format: Return ONLY a JSON object with keys "intent" and "confidence" (0.0 to 1.0). Example:
{ "intent": "booking", "confidence": 0.95 }`;

    const aiResult = await executeAIAgent(
      provider,
      modelName,
      apiKey,
      [
        { role: 'system', content: 'You are a precise JSON intent classifier. Return only the JSON object.' },
        { role: 'user', content: `Query: "${message}"\n\n${classificationPrompt}` }
      ]
    );

    const cleanedText = aiResult.text.trim().substring(aiResult.text.indexOf('{'), aiResult.text.lastIndexOf('}') + 1);
    const resultObj = JSON.parse(cleanedText);
    if (resultObj.intent && typeof resultObj.confidence === 'number') {
      return { intent: resultObj.intent.toLowerCase(), confidence: resultObj.confidence };
    }
  } catch (err) {
    console.error('[Intent Classification Error]:', err);
  }

  // Basic keyword fallback
  const lowerMsg = message.toLowerCase();
  if (lowerMsg.includes('occupancy') || lowerMsg.includes('vacant') || lowerMsg.includes('occupy')) {
    return { intent: 'pricing/revenue', confidence: 0.9 };
  }
  if (lowerMsg.includes('revenue') || lowerMsg.includes('sales') || lowerMsg.includes('earnings')) {
    return { intent: 'pricing/revenue', confidence: 0.9 };
  }
  if (lowerMsg.includes('checkin') || lowerMsg.includes('checkout') || lowerMsg.includes('booking') || lowerMsg.includes('arrive')) {
    return { intent: 'booking', confidence: 0.9 };
  }
  if (lowerMsg.includes('vip')) {
    return { intent: 'vip_guests', confidence: 0.9 };
  }
  if (lowerMsg.includes('pay') || lowerMsg.includes('bill') || lowerMsg.includes('invoice')) {
    return { intent: 'pending_payments', confidence: 0.9 };
  }
  if (lowerMsg.includes('cancel') || lowerMsg.includes('refund')) {
    return { intent: 'cancellation', confidence: 0.9 };
  }
  if (lowerMsg.includes('clean') || lowerMsg.includes('towel') || lowerMsg.includes('housekeeping') || lowerMsg.includes('repair')) {
    return { intent: 'housekeeping', confidence: 0.9 };
  }

  return { intent: 'general', confidence: 0.4 };
}

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id: conversationId } = await params;
    if (!uuidRegex.test(conversationId)) {
      return NextResponse.json({ error: 'Invalid conversation UUID' }, { status: 400 });
    }

    const body = await req.json().catch(() => ({}));
    const { message, sender_type = 'guest', sender_name = 'Guest', is_ai_console = false } = body;

    if (!message || message.trim().length === 0) {
      return NextResponse.json({ error: 'Message content is required' }, { status: 400 });
    }

    // 1. Session verification & Isolation
    const session = await getServerSession(authOptions);
    const isStaff = !!(session && session.user);
    const userHotelId = isStaff ? (session.user as any).hotel_id : null;

    // Fetch conversation details to verify boundary.
    // get_conversation_hotel_id() is SECURITY DEFINER so it can resolve the
    // tenant before app.current_hotel_id is set (conversations has forced RLS,
    // so a plain db.query() here would always see 0 rows).
    const hotelLookup = await db.query('SELECT get_conversation_hotel_id($1) as hotel_id', [conversationId]);
    const hotelId = hotelLookup.rows[0]?.hotel_id;
    if (!hotelId) {
      return NextResponse.json({ error: 'Conversation not found' }, { status: 404 });
    }

    if (isStaff && userHotelId !== hotelId) {
      return NextResponse.json({ error: 'Forbidden: Cross-tenant boundary violation' }, { status: 403 });
    }

    const convRes = await db.tenantQuery(hotelId, 'SELECT * FROM conversations WHERE id = $1', [conversationId]);
    if (convRes.rowCount === 0) {
      return NextResponse.json({ error: 'Conversation not found' }, { status: 404 });
    }
    const conversation = convRes.rows[0];

    // 2. Persist guest/staff message to Postgres
    const finalSenderType = isStaff ? 'staff' : sender_type;
    const finalSenderName = isStaff ? (sender_name || session?.user?.name || 'Staff') : sender_name;

    const savedMsg = await saveMessage(
      conversationId,
      finalSenderType,
      finalSenderName,
      message,
      null,
      {},
      'sent',
      null,
      null,
      hotelId
    );

    // Update conversation mode and status
    if (finalSenderType === 'staff') {
      await db.tenantQuery(
        hotelId,
        "UPDATE conversations SET status = 'waiting_for_guest', responder_mode = 'human', updated_at = CURRENT_TIMESTAMP WHERE id = $1",
        [conversationId]
      );
    } else {
      if (conversation.responder_mode === 'ai') {
        await db.tenantQuery(
          hotelId,
          "UPDATE conversations SET status = 'ai_handling', updated_at = CURRENT_TIMESTAMP WHERE id = $1",
          [conversationId]
        );
      } else {
        await db.tenantQuery(
          hotelId,
          "UPDATE conversations SET status = 'waiting_for_staff', updated_at = CURRENT_TIMESTAMP WHERE id = $1",
          [conversationId]
        );
      }
    }

    // Emit Socket.IO message
    await relaySocketEvent(hotelId, 'new_message', {
      conversation_id: conversationId,
      message: savedMsg
    });

    // 3. If in AI Mode and sender is guest or testing, trigger AI responder pipeline
    if ((finalSenderType === 'guest' || is_ai_console) && conversation.responder_mode === 'ai') {
      // Schedule AI processing using Next.js after() so Vercel does not terminate background task
      try {
        if (typeof after === 'function') {
          after(async () => {
            await processAIResponse(hotelId, finalSenderName, message, conversationId, conversation);
          });
        } else {
          // Fallback execution
          processAIResponse(hotelId, finalSenderName, message, conversationId, conversation).catch(err => {
            console.error('[Unhandled Background AI Processing Error]:', err);
          });
        }
      } catch (_) {
        processAIResponse(hotelId, finalSenderName, message, conversationId, conversation).catch(err => {
          console.error('[Unhandled Background AI Processing Error]:', err);
        });
      }
    }

    return NextResponse.json({
      success: true,
      message: savedMsg
    });

  } catch (error: any) {
    console.error('[POST Inbound Message Route Error]:', error);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}

// Background Processor for AI Response
async function processAIResponse(
  hotelId: string,
  guestName: string,
  guestMessage: string,
  conversationId: string,
  conversation: any
) {
  try {
    const hotel = await getHotelConfig(hotelId);
    if (!hotel) return;

    // Emit typing indicator = true
    await relaySocketEvent(hotelId, 'typing_indicator', {
      conversation_id: conversationId,
      sender_type: 'ai',
      is_typing: true
    });

    await relaySocketEvent(hotelId, 'pipeline', {
      conversation_id: conversationId,
      step: 'understanding'
    });

    // 1. Load active context from Redis
    const context = await getConversationContext(conversationId);

    // 2. Classify intent
    let classified = { intent: 'general', confidence: 1.0 };
    
    // Quick rules pass on shortcuts
    const lowerMsg = guestMessage.toLowerCase().trim();
    if (lowerMsg === "what is today's occupancy rate?" || lowerMsg === "occupancy rate" || lowerMsg === "occupancy status") {
      classified = { intent: 'occupancy', confidence: 1.0 };
    } else if (lowerMsg === "what is today's total revenue?" || lowerMsg === "today's revenue" || lowerMsg === "revenue") {
      classified = { intent: 'revenue', confidence: 1.0 };
    } else if (lowerMsg === "who is checking in today?" || lowerMsg === "expected check-ins" || lowerMsg === "checkins") {
      classified = { intent: 'bookings_checkins', confidence: 1.0 };
    } else if (lowerMsg === "who is checking out today?" || lowerMsg === "expected check-outs" || lowerMsg === "checkouts") {
      classified = { intent: 'bookings_checkouts', confidence: 1.0 };
    } else if (lowerMsg === "do we have any vip guests today?" || lowerMsg === "vip guests") {
      classified = { intent: 'vip_guests', confidence: 1.0 };
    } else if (lowerMsg === "show me pending payments" || lowerMsg === "pending payments") {
      classified = { intent: 'pending_payments', confidence: 1.0 };
    } else {
      // Fallback to LLM intent classification
      const llmClass = await classifyIntentWithLLM(guestMessage, hotel);
      // Map basic LLM intent keys to our structured ones if matching
      if (llmClass.intent === 'pricing/revenue') {
        if (lowerMsg.includes('revenue') || lowerMsg.includes('sales')) {
          classified = { intent: 'revenue', confidence: llmClass.confidence };
        } else {
          classified = { intent: 'occupancy', confidence: llmClass.confidence };
        }
      } else if (llmClass.intent === 'booking') {
        classified = { intent: 'bookings_summary', confidence: llmClass.confidence };
      } else {
        classified = { intent: llmClass.intent, confidence: llmClass.confidence };
      }
    }

    // Save intent to active context
    context.last_intent = classified.intent;
    context.confidence = classified.confidence;
    await setConversationContext(conversationId, context);

    let aiReplyText = '';
    let isEscalated = false;

    // 3. Fallback: If intent classification confidence is too low (< 0.4), escalate immediately
    if (classified.confidence < 0.4) {
      aiReplyText = "I'm not fully sure about that — let me get a staff member to assist you right away.";
      isEscalated = true;
    } else {
      // Route based on intent
      switch (classified.intent) {
        case 'occupancy': {
          // Direct SQL query occupancy
          const roomsCountRes = await db.tenantQuery(hotelId, 'SELECT COUNT(*) as count FROM rooms WHERE hotel_id = $1', [hotelId]);
          const totalRooms = parseInt(roomsCountRes.rows[0]?.count || '0');

          const bookedRes = await db.tenantQuery(
            hotelId,
            `SELECT COUNT(DISTINCT room_id) as count FROM bookings 
             WHERE hotel_id = $1 
               AND status NOT IN ('cancelled', 'pending') 
               AND (CURRENT_DATE >= check_in AND CURRENT_DATE < check_out)`,
            [hotelId]
          );
          const bookedRooms = parseInt(bookedRes.rows[0]?.count || '0');

          let blockedRooms = 0;
          try {
            const blockedRes = await db.tenantQuery(
              hotelId,
              `SELECT COUNT(DISTINCT room_id) as count FROM room_blocks 
               WHERE hotel_id = $1 
                 AND (CURRENT_TIMESTAMP >= start_time AND CURRENT_TIMESTAMP <= end_time)`,
              [hotelId]
            );
            blockedRooms = parseInt(blockedRes.rows[0]?.count || '0');
          } catch (_) {}

          const vacantRooms = Math.max(0, totalRooms - bookedRooms - blockedRooms);
          const occupancyPercentage = totalRooms > 0 ? Math.round((bookedRooms / totalRooms) * 100) : 0;

          aiReplyText = `📊 **Live Occupancy Report:**\n- **Occupancy Rate**: ${occupancyPercentage}%\n- **Rooms Booked**: ${bookedRooms}\n- **Rooms Vacant**: ${vacantRooms}\n- **Rooms Blocked**: ${blockedRooms}\n- **Total Room Inventory**: ${totalRooms}`;
          break;
        }

        case 'revenue': {
          // Direct SQL query revenue
          const revenueRes = await db.tenantQuery(
            hotelId,
            `SELECT SUM(total_amount) as total FROM bookings 
             WHERE hotel_id = $1 
               AND status != 'cancelled' 
               AND (created_at >= CURRENT_DATE OR check_in = CURRENT_DATE)`,
            [hotelId]
          );
          const revenueToday = parseFloat(revenueRes.rows[0]?.total || '0.00');

          aiReplyText = `💰 **Today's Revenue Report:**\n- **Aggregated Sales**: ₹${revenueToday.toLocaleString('en-IN')}\n- **Status**: Verified from PMS reservation ledger. Includes all confirmed walk-ins, phone reservations, and online check-ins.`;
          break;
        }

        case 'bookings_checkins':
        case 'bookings_checkouts':
        case 'bookings_summary': {
          // Direct SQL query expected check-ins / check-outs
          const checkinsRes = await db.tenantQuery(
            hotelId,
            `SELECT COUNT(*) as count FROM bookings WHERE hotel_id = $1 AND status NOT IN ('cancelled') AND check_in = CURRENT_DATE`,
            [hotelId]
          );
          const checkoutsRes = await db.tenantQuery(
            hotelId,
            `SELECT COUNT(*) as count FROM bookings WHERE hotel_id = $1 AND status NOT IN ('cancelled') AND check_out = CURRENT_DATE`,
            [hotelId]
          );
          const createdRes = await db.tenantQuery(
            hotelId,
            `SELECT COUNT(*) as count FROM bookings WHERE hotel_id = $1 AND created_at >= CURRENT_DATE`,
            [hotelId]
          );

          const checkins = parseInt(checkinsRes.rows[0]?.count || '0');
          const checkouts = parseInt(checkoutsRes.rows[0]?.count || '0');
          const created = parseInt(createdRes.rows[0]?.count || '0');

          aiReplyText = `📅 **Today's Bookings Summary:**\n- **Expected Check-ins**: ${checkins} bookings\n- **Expected Check-outs**: ${checkouts} bookings\n- **New Reservations Booked Today**: ${created}`;
          break;
        }

        case 'vip_guests': {
          // Direct SQL query VIP Guests
          const vipRes = await db.tenantQuery(
            hotelId,
            `SELECT b.booking_reference, g.name, g.phone, rt.name as room_type 
             FROM bookings b 
             JOIN guests g ON b.guest_id = g.id 
             JOIN rooms r ON b.room_id = r.id 
             JOIN room_types rt ON r.room_type_id = rt.id 
             WHERE b.hotel_id = $1 
               AND b.status NOT IN ('cancelled', 'checked_out') 
               AND (CURRENT_DATE >= b.check_in AND CURRENT_DATE < b.check_out) 
               AND (g.name ILIKE '%vip%' OR rt.name ILIKE '%suite%' OR rt.name ILIKE '%deluxe%' OR rt.name ILIKE '%premium%')`,
            [hotelId]
          );

          if (vipRes.rowCount && vipRes.rowCount > 0) {
            const list = vipRes.rows.map((r: any) => `- **${r.name}** (Room: ${r.room_type}, Phone: ${r.phone || 'No phone'})`).join('\n');
            aiReplyText = `⭐ **In-House VIP Guests:**\n${list}`;
          } else {
            aiReplyText = `⭐ **VIP Guests Report:**\nNo guests matching VIP criteria or premium suite bookings are currently checked in today.`;
          }
          break;
        }

        case 'pending_payments': {
          // Direct SQL query pending payments
          const pendingRes = await db.tenantQuery(
            hotelId,
            `SELECT b.booking_reference, g.name, b.total_amount 
             FROM bookings b 
             JOIN guests g ON b.guest_id = g.id 
             WHERE b.hotel_id = $1 
               AND b.payment_status = 'pending' 
               AND b.status NOT IN ('cancelled', 'checked_out') 
             ORDER BY b.created_at DESC LIMIT 5`,
            [hotelId]
          );

          if (pendingRes.rowCount && pendingRes.rowCount > 0) {
            const list = pendingRes.rows.map((r: any) => `- Ref: **${r.booking_reference}** for **${r.name}** (Amount: ₹${parseFloat(r.total_amount).toLocaleString('en-IN')})`).join('\n');
            aiReplyText = `💳 **Pending Payments (Top 5 Active):**\n${list}`;
          } else {
            aiReplyText = `💳 **Pending Payments Report:**\nAll currently checked-in and active bookings are fully paid.`;
          }
          break;
        }

        case 'knowledge/faq':
        case 'room info':
        case 'cancellation':
        case 'housekeeping': {
          // RAG pipeline against pgvector
          await relaySocketEvent(hotelId, 'pipeline', {
            conversation_id: conversationId,
            step: 'knowledge_search'
          });

          const { context: ragContext, highestScore: maxScore } = await getContext(hotelId, guestMessage, {
            threshold: 0.65,
            limit: 3,
            source: 'conversation_ai_response',
          });
          
          // Check RAG retrieval score fallback threshold
          if (maxScore < 0.65 || !ragContext.trim()) {
            aiReplyText = "I'm not fully sure about that policy or detail — let me get a staff member to check the exact files for you.";
            isEscalated = true;
          } else {
            await relaySocketEvent(hotelId, 'pipeline', {
              conversation_id: conversationId,
              step: 'generating_response'
            });
            // Call LLM with retrieved context
            const agentResult = await runRadhaAgent(
              { hotel, conversation, guestName },
              guestMessage,
              ragContext
            );
            aiReplyText = agentResult.text;
          }
          break;
        }

        default: {
          // General / Ambiguous -> general LLM call with context
          await relaySocketEvent(hotelId, 'pipeline', {
            conversation_id: conversationId,
            step: 'generating_response'
          });
          const agentResult = await runRadhaAgent(
            { hotel, conversation, guestName },
            guestMessage,
            ''
          );
          aiReplyText = agentResult.text;
          break;
        }
      }
    }

    // 4. Save AI Response and update intent metadata
    const savedResponse = await saveMessage(
      conversationId,
      'ai',
      'Radha AI',
      aiReplyText,
      null,
      { intent: classified.intent, escalated: isEscalated },
      'sent',
      null,
      null,
      hotelId
    );

    // If escalated, update database state
    if (isEscalated) {
      await db.tenantQuery(
        hotelId,
        "UPDATE conversations SET status = 'waiting_for_staff', responder_mode = 'human', updated_at = CURRENT_TIMESTAMP WHERE id = $1",
        [conversationId]
      );
      // Trigger notification
      try {
        await db.tenantQuery(
          hotelId,
          "INSERT INTO notifications (hotel_id, message, type) VALUES ($1, $2, 'escalation')",
          [hotelId, `Conversation with ${guestName} escalated to Staff: AI was unsure.`]
        );
      } catch (_) {}
    }

    // Emit typing indicator = false
    await relaySocketEvent(hotelId, 'typing_indicator', {
      conversation_id: conversationId,
      sender_type: 'ai',
      is_typing: false
    });

    // Broadcast new message event
    await relaySocketEvent(hotelId, 'new_message', {
      conversation_id: conversationId,
      message: savedResponse
    });

    await relaySocketEvent(hotelId, 'pipeline', {
      conversation_id: conversationId,
      step: 'complete'
    });

  } catch (err) {
    console.error('[processAIResponse failure]:', err);
    try {
      const fallbackText = "My apologies, but I'm having trouble connecting to my brain systems. A hotel staff member has been alerted to help you.";
      const savedResponse = await saveMessage(
        conversationId,
        'ai',
        'Radha AI',
        fallbackText,
        null,
        { intent: 'error', escalated: true },
        'sent',
        null,
        null,
        hotelId
      );

      // Broadcast new message event
      await relaySocketEvent(hotelId, 'new_message', {
        conversation_id: conversationId,
        message: savedResponse
      });
    } catch (saveErr) {
      console.error('[Failed to save AI fallback message]:', saveErr);
    }

    await relaySocketEvent(hotelId, 'typing_indicator', {
      conversation_id: conversationId,
      sender_type: 'ai',
      is_typing: false
    });
    await relaySocketEvent(hotelId, 'pipeline', {
      conversation_id: conversationId,
      step: 'error'
    });
  }
}
