import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { db } from '@/lib/db/client';
import {
  updateConversationMode,
  logHandoverEvent,
} from '@/lib/db';
import { relaySocketEvent } from '@/lib/socket/relay';

export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !session.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const staff_id = (session.user as any).id;
    const user_role = (session.user as any).role as string;
    const sessionHotelId = (session.user as any).hotel_id as string;

    const { conversation_id, action, hotel_id } = await req.json();

    if (!conversation_id || !action || !['pause', 'resume'].includes(action)) {
      return NextResponse.json({ error: 'Bad Request: Missing or invalid parameters' }, { status: 400 });
    }

    const lookupRes = await db.query('SELECT get_conversation_hotel_id($1) as hotel_id', [conversation_id]);
    const effectiveHotelId = hotel_id || lookupRes.rows[0]?.hotel_id;
    if (!effectiveHotelId) {
      return NextResponse.json({ error: 'Conversation not found' }, { status: 404 });
    }

    if (user_role !== 'Super Admin' && effectiveHotelId !== sessionHotelId) {
      return NextResponse.json({ error: 'Forbidden: Cross-tenant access denied.' }, { status: 403 });
    }

    if (action === 'pause') {
      await updateConversationMode(conversation_id, 'human', staff_id);
      await logHandoverEvent(conversation_id, staff_id, 'takeover', 'manual_takeover');

      await relaySocketEvent(effectiveHotelId, 'takeover', {
        conversation_id,
        responder_mode: 'human',
        assigned_staff_id: staff_id,
        reason: 'manual_takeover',
      });

      return NextResponse.json({
        success: true,
        responder_mode: 'human',
        assigned_staff_id: staff_id,
      });
    }

    if (action === 'resume') {
      const convRes = await db.tenantQuery(
        effectiveHotelId,
        'SELECT responder_mode FROM conversations WHERE id = $1',
        [conversation_id]
      );

      if (convRes.rowCount === 0) {
        return NextResponse.json({ error: 'Conversation not found' }, { status: 404 });
      }

      if (convRes.rows[0].responder_mode === 'ai') {
        return NextResponse.json({ success: true, message: 'Conversation already managed by AI' });
      }

      await updateConversationMode(conversation_id, 'ai', null);
      await logHandoverEvent(conversation_id, staff_id, 'return_to_ai', 'manual_takeover');

      await relaySocketEvent(effectiveHotelId, 'takeover', {
        conversation_id,
        responder_mode: 'ai',
        assigned_staff_id: null,
        reason: 'manual_takeover',
      });

      return NextResponse.json({
        success: true,
        responder_mode: 'ai',
        assigned_staff_id: null,
      });
    }

    return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
  } catch (error) {
    console.error('[POST Pause/Resume AI API Error]:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Internal Server Error' },
      { status: 500 }
    );
  }
}
