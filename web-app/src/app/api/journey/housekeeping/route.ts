import { NextRequest, NextResponse } from 'next/server';
import { getToken } from 'next-auth/jwt';
import { db } from '@/lib/db/client';
import { relaySocketEvent } from '@/lib/socket/relay';
import { createHousekeepingTask, updateTaskStatus } from '@/lib/journey/requests';

export async function GET(req: NextRequest) {
  try {
    const token = await getToken({ req, secret: process.env.NEXTAUTH_SECRET });
    if (!token) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const hotelId = searchParams.get('hotel_id') || (token as any).hotel_id;

    if (!hotelId) {
      return NextResponse.json({ error: 'hotel_id is required' }, { status: 400 });
    }

    if ((token as any).role !== 'Super Admin' && (token as any).hotel_id !== hotelId) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const status = searchParams.get('status') || '';
    const statusFilter = status ? `AND ht.status = $2` : '';
    const params: any[] = [hotelId];
    if (status) params.push(status);

    const query = `
      SELECT
        ht.id, ht.hotel_id, ht.room_id, ht.guest_id, ht.conversation_id,
        ht.task_type, ht.priority, ht.status, ht.assigned_to, ht.notes,
        ht.guest_notified, ht.requested_at, ht.completed_at, ht.created_at, ht.updated_at,
        r.room_number,
        g.name AS guest_name
      FROM housekeeping_tasks ht
      LEFT JOIN rooms r ON ht.room_id = r.id
      LEFT JOIN guests g ON ht.guest_id = g.id
      WHERE ht.hotel_id = $1 ${statusFilter}
      ORDER BY
        CASE ht.priority
          WHEN 'urgent' THEN 1
          WHEN 'high' THEN 2
          WHEN 'medium' THEN 3
          WHEN 'low' THEN 4
        END,
        ht.created_at DESC
      LIMIT 100
    `;
    const result = await db.tenantQuery(hotelId, query, params);

    return NextResponse.json({ success: true, tasks: result.rows });
  } catch (error: any) {
    console.error('[Housekeeping GET Error]:', error);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const token = await getToken({ req, secret: process.env.NEXTAUTH_SECRET });
    if (!token) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json();
    const { hotel_id, room_id, guest_id, conversation_id, task_type, notes, priority } = body;

    const hotelId = hotel_id || (token as any).hotel_id;
    if (!hotelId) {
      return NextResponse.json({ error: 'hotel_id is required' }, { status: 400 });
    }

    if ((token as any).role !== 'Super Admin' && (token as any).hotel_id !== hotelId) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    if (!room_id || !task_type) {
      return NextResponse.json({ error: 'room_id and task_type are required' }, { status: 400 });
    }

    const taskId = await createHousekeepingTask(
      hotelId,
      conversation_id || '',
      guest_id || '',
      room_id,
      task_type,
      notes || ''
    );

    if (priority) {
      await db.tenantQuery(
        hotelId,
        `UPDATE housekeeping_tasks SET priority = $1 WHERE id = $2`,
        [priority, taskId]
      );
    }

    return NextResponse.json({ success: true, task_id: taskId }, { status: 201 });
  } catch (error: any) {
    console.error('[Housekeeping POST Error]:', error);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const token = await getToken({ req, secret: process.env.NEXTAUTH_SECRET });
    if (!token) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json();
    const { task_id, status, notes, assigned_to } = body;

    if (!task_id) {
      return NextResponse.json({ error: 'task_id is required' }, { status: 400 });
    }

    const lookupRes = await db.query(
      `SELECT hotel_id FROM housekeeping_tasks WHERE id = $1`,
      [task_id]
    );
    if (lookupRes.rowCount === 0) {
      return NextResponse.json({ error: 'Task not found' }, { status: 404 });
    }
    const hotelId = lookupRes.rows[0].hotel_id;

    if ((token as any).role !== 'Super Admin' && (token as any).hotel_id !== hotelId) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const updates: string[] = [];
    const params: any[] = [];
    let paramIndex = 1;

    if (status) {
      updates.push(`status = $${paramIndex++}`);
      params.push(status);
    }
    if (notes !== undefined) {
      updates.push(`notes = $${paramIndex++}`);
      params.push(notes);
    }
    if (assigned_to !== undefined) {
      updates.push(`assigned_to = $${paramIndex++}`);
      params.push(assigned_to);
    }
    if (status === 'completed' || status === 'cancelled') {
      updates.push(`completed_at = $${paramIndex++}`);
      params.push(new Date().toISOString());
    }

    updates.push(`updated_at = CURRENT_TIMESTAMP`);

    if (updates.length === 1) {
      return NextResponse.json({ error: 'No fields to update' }, { status: 400 });
    }

    params.push(task_id);
    await db.tenantQuery(
      hotelId,
      `UPDATE housekeeping_tasks SET ${updates.join(', ')} WHERE id = $${paramIndex}`,
      params
    );

    if (status === 'completed' || status === 'cancelled') {
      await updateTaskStatus(task_id, 'housekeeping_tasks', status, notes || undefined);
    } else {
      await relaySocketEvent(hotelId, 'pipeline', {
        type: 'housekeeping_task_updated',
        taskId: task_id,
        status,
      });
    }

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error('[Housekeeping PATCH Error]:', error);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}
