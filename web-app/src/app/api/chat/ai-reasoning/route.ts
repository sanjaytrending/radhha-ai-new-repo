import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { db } from '@/lib/db/client';

export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !session.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { conversation_id, reasoning_text, tool_calls, confidence_score, suggested_action } = await req.json();

    if (!conversation_id || !reasoning_text) {
      return NextResponse.json({ error: 'Bad Request: Missing required fields' }, { status: 400 });
    }

    const lookupRes = await db.query('SELECT get_conversation_hotel_id($1) as hotel_id', [conversation_id]);
    const hotelId = lookupRes.rows[0]?.hotel_id;
    if (!hotelId) {
      return NextResponse.json({ error: 'Conversation not found' }, { status: 404 });
    }

    const meta = {
      reasoning: reasoning_text,
      tool_calls: tool_calls || [],
      confidence: confidence_score ?? null,
      suggested_action: suggested_action || null,
      logged_at: new Date().toISOString(),
    };

    const insertQuery = `
      INSERT INTO messages (conversation_id, sender_type, sender_name, message, meta)
      VALUES ($1, 'ai', 'AI Reasoning', '', $2)
      RETURNING id, conversation_id, sender_type, sender_name, message, meta, timestamp
    `;
    const result = await db.tenantQuery(hotelId, insertQuery, [conversation_id, JSON.stringify(meta)]);

    return NextResponse.json({ success: true, reasoning_entry: result.rows[0] });
  } catch (error) {
    console.error('[POST AI Reasoning API Error]:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Internal Server Error' },
      { status: 500 }
    );
  }
}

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

    const query = `
      SELECT id, conversation_id, sender_type, sender_name, message, meta, timestamp
      FROM messages
      WHERE conversation_id = $1 AND sender_type = 'ai' AND meta ? 'reasoning'
      ORDER BY timestamp DESC
      LIMIT 50
    `;
    const result = await db.tenantQuery(hotelId, query, [conversation_id]);

    return NextResponse.json({ reasoning_entries: result.rows });
  } catch (error) {
    console.error('[GET AI Reasoning API Error]:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Internal Server Error' },
      { status: 500 }
    );
  }
}
