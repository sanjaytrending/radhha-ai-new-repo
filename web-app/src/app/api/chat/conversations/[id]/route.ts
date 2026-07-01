import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { db } from '@/lib/db/client';
import { logSecurityEvent, writeAuditLog } from '@/lib/security/audit';

/**
 * PATCH /api/chat/conversations/[id]
 * Updates conversation metadata: title, is_favorite, is_archived, is_pinned, tags, conversation_context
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

    const { id: conversationId } = await params;
    const hotelId = (session.user as any).hotel_id;
    const userId = (session.user as any).id;
    const ip = req.headers.get('x-forwarded-for') || '127.0.0.1';

    const body = await req.json();
    const { title, is_favorite, is_archived, is_pinned, tags, conversation_context } = body;

    // Build dynamic UPDATE
    const updates: string[] = [];
    const values: any[] = [];
    let paramIdx = 1;

    if (title !== undefined) {
      updates.push(`title = $${paramIdx++}`);
      values.push(title);
    }
    if (is_favorite !== undefined) {
      updates.push(`is_favorite = $${paramIdx++}`);
      values.push(is_favorite);
    }
    if (is_archived !== undefined) {
      updates.push(`is_archived = $${paramIdx++}`);
      values.push(is_archived);
    }
    if (is_pinned !== undefined) {
      updates.push(`is_pinned = $${paramIdx++}`);
      values.push(is_pinned);
    }
    if (tags !== undefined) {
      updates.push(`tags = $${paramIdx++}`);
      values.push(tags);
    }
    if (conversation_context !== undefined) {
      updates.push(`conversation_context = conversation_context || $${paramIdx++}::jsonb`);
      values.push(JSON.stringify(conversation_context));
    }
    updates.push(`updated_at = CURRENT_TIMESTAMP`);

    if (updates.length === 0) {
      return NextResponse.json({ success: false, error: 'No fields to update' }, { status: 400 });
    }

    values.push(conversationId);
    values.push(hotelId);

    const query = `
      UPDATE conversations
      SET ${updates.join(', ')}
      WHERE id = $${paramIdx++} AND hotel_id = $${paramIdx}
      RETURNING id, title, is_favorite, is_archived, is_pinned, tags, updated_at
    `;

    const result = await db.tenantQuery(hotelId, query, values);
    if (result.rowCount === 0) {
      return NextResponse.json({ success: false, error: 'Conversation not found' }, { status: 404 });
    }

    writeAuditLog(userId, hotelId, 'UPDATE_CONVERSATION', 'conversations', conversationId, null, ip, null, {
      updated_fields: Object.keys(body)
    });

    return NextResponse.json({ success: true, conversation: result.rows[0] });
  } catch (error: any) {
    console.error('[PATCH Conversation Error]:', error);
    return NextResponse.json({ success: false, error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}

/**
 * DELETE /api/chat/conversations/[id]
 * Soft-deletes a conversation (sets status=closed, is_archived=true)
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

    const { id: conversationId } = await params;
    const hotelId = (session.user as any).hotel_id;
    const userId = (session.user as any).id;
    const ip = req.headers.get('x-forwarded-for') || '127.0.0.1';

    // Soft delete — archive and close
    const query = `
      UPDATE conversations
      SET is_archived = TRUE, status = 'closed', updated_at = CURRENT_TIMESTAMP
      WHERE id = $1 AND hotel_id = $2
      RETURNING id
    `;
    const result = await db.tenantQuery(hotelId, query, [conversationId, hotelId]);

    if (result.rowCount === 0) {
      return NextResponse.json({ success: false, error: 'Conversation not found' }, { status: 404 });
    }

    writeAuditLog(userId, hotelId, 'DELETE_CONVERSATION', 'conversations', conversationId, null, ip, null, {
      action: 'soft_delete_archive'
    });

    return NextResponse.json({ success: true, message: 'Conversation archived' });
  } catch (error: any) {
    console.error('[DELETE Conversation Error]:', error);
    return NextResponse.json({ success: false, error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}
