import { NextResponse } from 'next/server';
import { getConversationHistory, saveMessage, updateConversationStatus } from '@/lib/db';
import { relaySocketEvent } from '@/lib/socket/relay';
import { db } from '@/lib/db/client';
import { sendWhatsAppMessage } from '@/lib/whatsapp/api';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { writeAuditLog, logSecurityEvent } from '@/lib/security/audit';

const uuidRegex = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

const getMessagesQuerySchema = z.object({
  conversation_id: z.string().regex(uuidRegex, { message: 'conversation_id must be a valid UUID' }),
});

const postMessageSchema = z.object({
  conversation_id: z.string().regex(uuidRegex, { message: 'conversation_id must be a valid UUID' }),
  message: z.string().min(1, { message: 'message cannot be empty' }),
  sender_name: z.string().min(1, { message: 'sender_name is required' }),
  staff_id: z.string().regex(uuidRegex).optional().nullable(),
  message_uuid: z.string().regex(uuidRegex).optional().nullable(),
  idempotency_key: z.string().optional().nullable(),
});


export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const conversationId = searchParams.get('conversation_id');
    const guestTokenParam = searchParams.get('guest_token');

    // Parse and validate query params
    const validation = getMessagesQuerySchema.safeParse({ conversation_id: conversationId });
    if (!validation.success) {
      return NextResponse.json({ error: 'Validation failed', details: validation.error.flatten().fieldErrors }, { status: 400 });
    }

    const ipAddress = req.headers.get('x-forwarded-for') || '0.0.0.0';
    const userAgent = req.headers.get('user-agent') || 'Unknown';

    // 1. Resolve Session Context (Staff Check)
    const session = await getServerSession(authOptions);
    let hotelId: string | null = null;
    let userId: string | null = null;
    let isStaff = false;

    if (session && session.user) {
      hotelId = (session.user as any).hotel_id;
      userId = (session.user as any).id;
      isStaff = true;
    }

    // 2. Fallback to guest_token
    if (!isStaff) {
      let tokenString = guestTokenParam;
      if (!tokenString) {
        const authHeader = req.headers.get('authorization');
        if (authHeader && authHeader.startsWith('Bearer ')) {
          tokenString = authHeader.substring(7);
        }
      }

      if (!tokenString) {
        return NextResponse.json({ error: 'Unauthorized: Session or guest token required' }, { status: 401 });
      }

      const jwtSecret = process.env.JWT_SECRET;
      if (!jwtSecret) {
        return NextResponse.json({ error: 'Internal Server Configuration Error' }, { status: 500 });
      }

      try {
        const decoded = jwt.verify(tokenString, jwtSecret) as {
          conversation_id?: string;
          hotel_id?: string;
          role?: string;
        };

        if (decoded.role !== 'guest' || decoded.conversation_id !== conversationId) {
          return NextResponse.json({ error: 'Forbidden: Invalid token scope' }, { status: 403 });
        }

        hotelId = decoded.hotel_id || null;
      } catch {
        return NextResponse.json({ error: 'Unauthorized: Invalid or expired guest token' }, { status: 401 });
      }
    }

    if (!hotelId) {
      return NextResponse.json({ error: 'hotel_id could not be resolved' }, { status: 400 });
    }

    // 3. Verify conversation exists and belongs to the resolved hotel_id
    // Use tenantQuery to respect RLS (radha_app role requires app.current_hotel_id context)
    const checkQuery = `SELECT hotel_id FROM conversations WHERE id = $1 AND hotel_id = $2`;
    const checkRes = await db.tenantQuery(hotelId, checkQuery, [conversationId, hotelId]);

    if (checkRes.rowCount === 0) {
      return NextResponse.json({ error: 'Conversation not found.' }, { status: 404 });
    }

    const actualHotelId = checkRes.rows[0].hotel_id;
    if (actualHotelId !== hotelId) {
      logSecurityEvent(
        hotelId,
        userId,
        'permission_denial',
        'critical',
        ipAddress,
        {
          reason: 'BOLA conversation access violation attempt',
          attempted_conversation_id: conversationId,
          actual_hotel_id: actualHotelId
        }
      );
      return NextResponse.json({ error: 'Forbidden: Conversation ownership mismatch.' }, { status: 403 });
    }

    // 4. Set PostgreSQL transaction configuration and fetch messages
    const pgClient = await db.getClient();
    let messages: any[] = [];

    try {
      await pgClient.query('BEGIN');
      await pgClient.query(`SELECT set_config('app.current_hotel_id', $1, true)`, [hotelId]);
      messages = await getConversationHistory(conversationId!, 50);
      await pgClient.query('COMMIT');
    } catch (e) {
      await pgClient.query('ROLLBACK');
      throw e;
    } finally {
      pgClient.release();
    }

    // 5. Write operational audit log
    writeAuditLog(
      userId,
      hotelId,
      'VIEW_CONVERSATION_MESSAGES',
      'conversations',
      conversationId!,
      null,
      ipAddress,
      userAgent,
      { is_staff: isStaff }
    );

    return NextResponse.json({
      success: true,
      messages
    });
  } catch (error) {
    console.error('[GET Messages Route Error]:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Internal Server Error' },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  try {
    const ipAddress = req.headers.get('x-forwarded-for') || '0.0.0.0';
    const userAgent = req.headers.get('user-agent') || 'Unknown';

    // 1. Authenticate Staff user session
    const session = await getServerSession(authOptions);
    if (!session || !session.user) {
      return NextResponse.json({ error: 'Unauthorized: Authenticated session required' }, { status: 401 });
    }

    const { hotel_id: sessionHotelId, id: staffUserId } = session.user as any;
    const body = await req.json().catch(() => ({}));

    // 2. Validate input parameters
    const validation = postMessageSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json(
        { error: 'Validation failed', details: validation.error.flatten().fieldErrors },
        { status: 400 }
      );
    }

    const {
      conversation_id,
      message,
      sender_name,
      staff_id,
      message_uuid,
      idempotency_key
    } = validation.data;

    // 3. Resolve conversation and verify tenant ownership (BOLA check)
    const convRes = await db.tenantQuery(sessionHotelId, 'SELECT hotel_id, platform, guest_id FROM conversations WHERE id = $1', [conversation_id]);
    if (convRes.rowCount === 0) {
      return NextResponse.json({ error: 'Conversation not found.' }, { status: 404 });
    }

    const conv = convRes.rows[0];
    if (conv.hotel_id !== sessionHotelId) {
      logSecurityEvent(
        sessionHotelId,
        staffUserId,
        'permission_denial',
        'critical',
        ipAddress,
        {
          reason: 'BOLA staff message write violation attempt',
          conversation_id,
          attempted_hotel_id: sessionHotelId,
          target_hotel_id: conv.hotel_id
        }
      );
      return NextResponse.json({ error: 'Forbidden: Tenant scope violation.' }, { status: 403 });
    }

    // 4. Save Staff Reply in database under client-specific RLS transaction scope
    const pgClient = await db.getClient();
    let savedMsg;

    try {
      await pgClient.query('BEGIN');
      await pgClient.query(`SELECT set_config('app.current_hotel_id', $1, true)`, [sessionHotelId]);

      savedMsg = await saveMessage(
        conversation_id,
        'staff',
        sender_name,
        message,
        null,
        { staff_id },
        'queued',
        message_uuid || null,
        idempotency_key || null
      );

      // Update conversation state to waiting_for_guest (since staff replied)
      await updateConversationStatus(conversation_id, 'waiting_for_guest');

      await pgClient.query('COMMIT');
    } catch (dbErr) {
      await pgClient.query('ROLLBACK');
      throw dbErr;
    } finally {
      pgClient.release();
    }

    // 5. Broadcast the message to dashboard staff instances
    await relaySocketEvent(sessionHotelId, 'new_message', {
      conversation_id,
      message: savedMsg
    });

    // 6. Check platform. If WhatsApp, hook into Meta Graph API
    if (conv.platform === 'whatsapp') {
      const phoneRes = await db.tenantQuery(sessionHotelId, 'SELECT phone FROM guests WHERE id = $1', [conv.guest_id]);
      const phone = phoneRes.rows[0]?.phone;

      if (!phone) {
        throw new Error('E.164 phone details missing from guest conversation record.');
      }

      console.log(`[WhatsApp Outbound] Routing staff response to Meta Graph API...`);
      try {
        await sendWhatsAppMessage(
          sessionHotelId,
          conversation_id,
          phone,
          { type: 'text', text: message },
          savedMsg.id
        );
      } catch (err: any) {
        console.error('[WhatsApp Outbound Dispatch Error]:', err.message);
        return NextResponse.json(
          {
            success: false,
            error: err.message || 'WhatsApp message dispatch failed.'
          },
          { status: 400 }
        );
      }
    } else {
      // For webchat, we can immediately promote the queued message status to sent
      await db.tenantQuery(sessionHotelId, "UPDATE messages SET delivery_status = 'sent' WHERE id = $1", [savedMsg.id]);
      savedMsg.delivery_status = 'sent';

      // Re-broadcast status updates
      await relaySocketEvent(sessionHotelId, 'delivery_receipt', {
        conversation_id,
        message_id: savedMsg.id,
        delivery_status: 'sent'
      });
    }

    // Refetch the message to return correct delivery status
    const finalMsgRes = await db.tenantQuery(sessionHotelId, 'SELECT * FROM messages WHERE id = $1', [savedMsg.id]);
    const finalMsg = finalMsgRes.rows[0] || savedMsg;

    writeAuditLog(
      staffUserId,
      sessionHotelId,
      'POST_STAFF_MESSAGE',
      'messages',
      finalMsg.id,
      null,
      ipAddress,
      userAgent,
      { conversation_id }
    );

    return NextResponse.json({
      success: true,
      message: finalMsg
    });

  } catch (error) {
    console.error('[POST Messages Route Error]:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Internal Server Error' },
      { status: 500 }
    );
  }
}
