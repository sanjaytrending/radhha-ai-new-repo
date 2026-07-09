import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { db } from '@/lib/db/client';

export async function GET(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !session.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const conversation_id = searchParams.get('conversation_id');

    if (!conversation_id) {
      return NextResponse.json({ error: 'Bad Request: Missing conversation_id' }, { status: 400 });
    }

    const lookupRes = await db.query('SELECT get_conversation_hotel_id($1) as hotel_id', [conversation_id]);
    const hotelId = lookupRes.rows[0]?.hotel_id;
    if (!hotelId) {
      return NextResponse.json({ error: 'Conversation not found' }, { status: 404 });
    }

    const convQuery = `
      SELECT id, responder_mode, status, escalation_status, assigned_staff_id, meta
      FROM conversations
      WHERE id = $1
    `;
    const convRes = await db.tenantQuery(hotelId, convQuery, [conversation_id]);

    if (convRes.rowCount === 0) {
      return NextResponse.json({ error: 'Conversation not found' }, { status: 404 });
    }

    const conversation = convRes.rows[0];

    const reasoningQuery = `
      SELECT id, meta, timestamp
      FROM messages
      WHERE conversation_id = $1 AND sender_type = 'ai' AND meta ? 'reasoning'
      ORDER BY timestamp DESC
      LIMIT 5
    `;
    const reasoningRes = await db.tenantQuery(hotelId, reasoningQuery, [conversation_id]);

    return NextResponse.json({
      responder_mode: conversation.responder_mode,
      status: conversation.status,
      escalation_status: conversation.escalation_status,
      assigned_staff_id: conversation.assigned_staff_id,
      ai_settings: conversation.meta?.ai_settings || {},
      recent_reasoning: reasoningRes.rows,
    });
  } catch (error) {
    console.error('[GET AI Mode API Error]:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Internal Server Error' },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !session.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const user_role = (session.user as any).role as string;
    const sessionHotelId = (session.user as any).hotel_id as string;

    const { conversation_id, auto_escalate_on_sentiment, max_ai_turns, hotel_id } = await req.json();

    if (!conversation_id) {
      return NextResponse.json({ error: 'Bad Request: Missing conversation_id' }, { status: 400 });
    }

    const lookupRes = await db.query('SELECT get_conversation_hotel_id($1) as hotel_id', [conversation_id]);
    const effectiveHotelId = hotel_id || lookupRes.rows[0]?.hotel_id;
    if (!effectiveHotelId) {
      return NextResponse.json({ error: 'Conversation not found' }, { status: 404 });
    }

    if (user_role !== 'Super Admin' && effectiveHotelId !== sessionHotelId) {
      return NextResponse.json({ error: 'Forbidden: Cross-tenant access denied.' }, { status: 403 });
    }

    const existingRes = await db.tenantQuery(
      effectiveHotelId,
      'SELECT meta FROM conversations WHERE id = $1',
      [conversation_id]
    );

    if (existingRes.rowCount === 0) {
      return NextResponse.json({ error: 'Conversation not found' }, { status: 404 });
    }

    const existingMeta = existingRes.rows[0]?.meta || {};
    const updatedSettings = {
      ...(existingMeta.ai_settings || {}),
      ...(auto_escalate_on_sentiment !== undefined ? { auto_escalate_on_sentiment } : {}),
      ...(max_ai_turns !== undefined ? { max_ai_turns } : {}),
    };

    const updateQuery = `
      UPDATE conversations
      SET meta = jsonb_set(COALESCE(meta, '{}'::jsonb), '{ai_settings}', $1::jsonb),
          updated_at = CURRENT_TIMESTAMP
      WHERE id = $2
    `;
    await db.tenantQuery(effectiveHotelId, updateQuery, [JSON.stringify(updatedSettings), conversation_id]);

    return NextResponse.json({ success: true, ai_settings: updatedSettings });
  } catch (error) {
    console.error('[POST AI Mode API Error]:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Internal Server Error' },
      { status: 500 }
    );
  }
}
