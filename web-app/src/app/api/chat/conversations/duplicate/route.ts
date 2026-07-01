import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { db } from '@/lib/db/client';
import { writeAuditLog } from '@/lib/security/audit';

/**
 * POST /api/chat/conversations/duplicate
 * Duplicates a conversation including all its messages
 * Body: { conversation_id: string }
 */
export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const hotelId = (session.user as any).hotel_id;
    const userId = (session.user as any).id;
    const ip = req.headers.get('x-forwarded-for') || '127.0.0.1';

    const body = await req.json();
    const { conversation_id } = body;

    if (!conversation_id) {
      return NextResponse.json({ success: false, error: 'conversation_id is required' }, { status: 400 });
    }

    const client = await db.getClient();
    let newConversation: any;

    try {
      await client.query('BEGIN');
      await client.query(`SELECT set_config('app.current_hotel_id', $1, true)`, [hotelId]);

      // Fetch original conversation
      const origRes = await client.query(
        `SELECT * FROM conversations WHERE id = $1 AND hotel_id = $2`,
        [conversation_id, hotelId]
      );
      if (origRes.rowCount === 0) {
        await client.query('ROLLBACK');
        return NextResponse.json({ success: false, error: 'Conversation not found' }, { status: 404 });
      }

      const orig = origRes.rows[0];

      // Create duplicate conversation
      const dupRes = await client.query(
        `INSERT INTO conversations (
          hotel_id, guest_id, platform, status, responder_mode,
          title, is_favorite, is_archived, is_pinned, tags
        ) VALUES ($1, $2, $3, 'new', 'ai', $4, FALSE, FALSE, FALSE, '{}')
        RETURNING *`,
        [
          hotelId,
          orig.guest_id,
          orig.platform,
          orig.title ? `${orig.title} (Copy)` : null
        ]
      );
      newConversation = dupRes.rows[0];

      // Fetch all messages from original
      const msgsRes = await client.query(
        `SELECT sender_type, sender_name, message, media_url, meta
         FROM messages
         WHERE conversation_id = $1
         ORDER BY timestamp ASC`,
        [conversation_id]
      );

      // Bulk insert messages into new conversation
      for (const msg of msgsRes.rows) {
        await client.query(
          `INSERT INTO messages (
            conversation_id, sender_type, sender_name, message, media_url, meta, delivery_status
          ) VALUES ($1, $2, $3, $4, $5, $6, 'sent')`,
          [
            newConversation.id,
            msg.sender_type,
            msg.sender_name,
            msg.message,
            msg.media_url,
            msg.meta
          ]
        );
      }

      await client.query('COMMIT');

      writeAuditLog(userId, hotelId, 'DUPLICATE_CONVERSATION', 'conversations', newConversation.id, null, ip, null, {
        source_conversation_id: conversation_id,
        message_count: msgsRes.rowCount
      });

    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }

    return NextResponse.json({
      success: true,
      conversation: {
        id: newConversation.id,
        guest_id: newConversation.guest_id,
        title: newConversation.title,
        platform: newConversation.platform,
        status: newConversation.status,
        responder_mode: newConversation.responder_mode,
        created_at: newConversation.created_at,
        updated_at: newConversation.updated_at
      }
    });
  } catch (error: any) {
    console.error('[Duplicate Conversation Error]:', error);
    return NextResponse.json({ success: false, error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}
