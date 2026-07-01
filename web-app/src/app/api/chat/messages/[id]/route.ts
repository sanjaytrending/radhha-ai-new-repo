import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { db } from '@/lib/db/client';
import { writeAuditLog } from '@/lib/security/audit';

const uuidRegex = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

/**
 * PATCH /api/chat/messages/[id]
 * Edits a message's text content.
 */
export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const { id: messageId } = await params;
    const hotelId = (session.user as any).hotel_id;
    const userId = (session.user as any).id;
    const ip = req.headers.get('x-forwarded-for') || '127.0.0.1';

    if (!uuidRegex.test(messageId)) {
      return NextResponse.json({ success: false, error: 'Invalid message ID' }, { status: 400 });
    }

    const body = await req.json();
    const { message } = body;

    if (!message || typeof message !== 'string' || message.trim() === '') {
      return NextResponse.json({ success: false, error: 'Message content cannot be empty' }, { status: 400 });
    }

    // Update the message, verifying it belongs to a conversation owned by the staff's hotel
    const query = `
      UPDATE messages
      SET message = $1
      WHERE id = $2 AND conversation_id IN (
        SELECT id FROM conversations WHERE hotel_id = $3
      )
      RETURNING *
    `;

    const result = await db.tenantQuery(hotelId, query, [message, messageId, hotelId]);
    if (result.rowCount === 0) {
      return NextResponse.json({ success: false, error: 'Message not found or access denied' }, { status: 404 });
    }

    writeAuditLog(userId, hotelId, 'EDIT_MESSAGE', 'messages', messageId, null, ip, null, {
      message_length: message.length
    });

    return NextResponse.json({ success: true, message: result.rows[0] });
  } catch (error: any) {
    console.error('[PATCH Message Error]:', error);
    return NextResponse.json({ success: false, error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}

/**
 * DELETE /api/chat/messages/[id]
 * Deletes a message by ID.
 */
export async function DELETE(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const { id: messageId } = await params;
    const hotelId = (session.user as any).hotel_id;
    const userId = (session.user as any).id;
    const ip = req.headers.get('x-forwarded-for') || '127.0.0.1';

    if (!uuidRegex.test(messageId)) {
      return NextResponse.json({ success: false, error: 'Invalid message ID' }, { status: 400 });
    }

    // Delete the message, verifying it belongs to a conversation owned by the staff's hotel
    const query = `
      DELETE FROM messages
      WHERE id = $1 AND conversation_id IN (
        SELECT id FROM conversations WHERE hotel_id = $2
      )
      RETURNING id
    `;

    const result = await db.tenantQuery(hotelId, query, [messageId, hotelId]);
    if (result.rowCount === 0) {
      return NextResponse.json({ success: false, error: 'Message not found or access denied' }, { status: 404 });
    }

    writeAuditLog(userId, hotelId, 'DELETE_MESSAGE', 'messages', messageId, null, ip, null, {
      deleted_id: messageId
    });

    return NextResponse.json({ success: true, message: 'Message deleted successfully' });
  } catch (error: any) {
    console.error('[DELETE Message Error]:', error);
    return NextResponse.json({ success: false, error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}
