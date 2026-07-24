import { NextRequest, NextResponse } from 'next/server';
import { getToken } from 'next-auth/jwt';
import { db } from '@/lib/db/client';
import { relaySocketEvent } from '@/lib/socket/relay';
import { createMaintenanceTicket, updateTaskStatus } from '@/lib/journey/requests';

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
    const category = searchParams.get('category') || '';
    const statusFilter = status ? `AND mt.status = $2` : '';
    const categoryFilter = category ? `AND mt.category = $3` : '';

    let params: any[] = [hotelId];
    if (status) params.push(status);
    if (category) params.push(category);

    const query = `
      SELECT
        mt.id, mt.hotel_id, mt.guest_id, mt.conversation_id, mt.room_id,
        mt.title, mt.description, mt.category, mt.priority, mt.status,
        mt.assigned_to AS assigned_tech, mt.resolution_notes, mt.guest_notified,
        mt.created_at, mt.resolved_at, mt.updated_at,
        NULL AS sla_deadline,
        r.room_number,
        g.name AS guest_name,
        u.name AS assigned_name
      FROM maintenance_tickets mt
      LEFT JOIN rooms r ON mt.room_id = r.id
      LEFT JOIN guests g ON mt.guest_id = g.id
      LEFT JOIN users u ON mt.assigned_to = u.id
      WHERE mt.hotel_id = $1 ${statusFilter} ${categoryFilter}
      ORDER BY
        CASE mt.priority
          WHEN 'urgent' THEN 1
          WHEN 'high' THEN 2
          WHEN 'medium' THEN 3
          WHEN 'low' THEN 4
        END,
        mt.created_at DESC
      LIMIT 100
    `;
    const result = await db.tenantQuery(hotelId, query, params);

    return NextResponse.json({ success: true, tickets: result.rows });
  } catch (error: any) {
    console.error('[Maintenance GET Error]:', error);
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
    const { hotel_id, room_id, guest_id, conversation_id, category, description, title, priority } = body;

    const hotelId = hotel_id || (token as any).hotel_id;
    if (!hotelId) {
      return NextResponse.json({ error: 'hotel_id is required' }, { status: 400 });
    }

    if ((token as any).role !== 'Super Admin' && (token as any).hotel_id !== hotelId) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    if (!description) {
      return NextResponse.json({ error: 'description is required' }, { status: 400 });
    }

    const ticketId = await createMaintenanceTicket(
      hotelId,
      conversation_id || '',
      guest_id || '',
      room_id || '',
      category || 'other',
      description,
      priority || 'medium'
    );

    if (title) {
      await db.tenantQuery(
        hotelId,
        `UPDATE maintenance_tickets SET title = $1 WHERE id = $2`,
        [title, ticketId]
      );
    }

    return NextResponse.json({ success: true, ticket_id: ticketId }, { status: 201 });
  } catch (error: any) {
    console.error('[Maintenance POST Error]:', error);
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
    const { hotel_id, action, ticket_id, tech_id, status, resolution_notes, assigned_to } = body;
    const hotelId = hotel_id || (token as any).hotel_id;

    if (!ticket_id) {
      return NextResponse.json({ error: 'ticket_id is required' }, { status: 400 });
    }

    const lookupRes = await db.query(
      `SELECT hotel_id FROM maintenance_tickets WHERE id = $1`,
      [ticket_id]
    );
    if (lookupRes.rowCount === 0) {
      return NextResponse.json({ error: 'Ticket not found' }, { status: 404 });
    }
    const resolvedHotelId = lookupRes.rows[0].hotel_id;

    if (!hotelId) {
      return NextResponse.json({ error: 'hotel_id is required' }, { status: 400 });
    }
    if ((token as any).role !== 'Super Admin' && (token as any).hotel_id !== resolvedHotelId) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    // Support the dashboard's action-based PATCH (assign | resolve | close)
    // as well as the legacy field-based PATCH.
    const effectiveAction = action || status;
    switch (effectiveAction) {
      case 'assign': {
        if (!tech_id && !assigned_to) {
          return NextResponse.json({ error: 'tech_id is required' }, { status: 400 });
        }
        await db.tenantQuery(
          resolvedHotelId,
          `UPDATE maintenance_tickets SET assigned_to = $1, status = 'assigned', updated_at = CURRENT_TIMESTAMP WHERE id = $2`,
          [tech_id || assigned_to, ticket_id]
        );
        await relaySocketEvent(resolvedHotelId, 'pipeline', { type: 'maintenance_ticket_updated', ticketId: ticket_id, status: 'assigned' });
        return NextResponse.json({ success: true });
      }
      case 'resolve':
        await updateTaskStatus(ticket_id, 'maintenance_tickets', 'resolved', resolution_notes || undefined);
        return NextResponse.json({ success: true });
      case 'close':
        await updateTaskStatus(ticket_id, 'maintenance_tickets', 'closed', resolution_notes || undefined);
        return NextResponse.json({ success: true });
      default:
        break;
    }

    // Legacy field-based update
    const updates: string[] = [];
    const params: any[] = [];
    let paramIndex = 1;

    if (status) {
      updates.push(`status = $${paramIndex++}`);
      params.push(status);
    }
    if (resolution_notes !== undefined) {
      updates.push(`resolution_notes = $${paramIndex++}`);
      params.push(resolution_notes);
    }
    if (assigned_to !== undefined) {
      updates.push(`assigned_to = $${paramIndex++}`);
      params.push(assigned_to);
    }
    if (status === 'resolved' || status === 'closed') {
      updates.push(`resolved_at = $${paramIndex++}`);
      params.push(new Date().toISOString());
    }

    updates.push(`updated_at = CURRENT_TIMESTAMP`);

    if (updates.length === 1) {
      return NextResponse.json({ error: 'No fields to update' }, { status: 400 });
    }

    params.push(ticket_id);
    await db.tenantQuery(
      resolvedHotelId,
      `UPDATE maintenance_tickets SET ${updates.join(', ')} WHERE id = $${paramIndex}`,
      params
    );

    if (status === 'resolved' || status === 'closed' || status === 'cancelled') {
      await updateTaskStatus(ticket_id, 'maintenance_tickets', status, resolution_notes || undefined);
    } else {
      await relaySocketEvent(resolvedHotelId, 'pipeline', {
        type: 'maintenance_ticket_updated',
        ticketId: ticket_id,
        status,
      });
    }

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error('[Maintenance PATCH Error]:', error);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}
