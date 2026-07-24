import { NextRequest, NextResponse } from 'next/server';
import { getToken } from 'next-auth/jwt';
import { db } from '@/lib/db/client';
import { relaySocketEvent } from '@/lib/socket/relay';
import { createHousekeepingTask, updateTaskStatus } from '@/lib/journey/requests';

function isAuthorized(token: any, hotelId: string): boolean {
  if (!token) return false;
  if (token.role === 'Super Admin') return true;
  return token.hotel_id === hotelId;
}

/**
 * Maps a room + its latest housekeeping task + occupancy into the
 * HousekeepingRoom status the dashboard expects (clean | dirty | occupied |
 * inspected | out-of-order). Only those five values are valid downstream.
 */
function deriveRoomStatus(roomStatus: string, bookingStatus: string | null, hkStatus: string | null): string {
  if (bookingStatus === 'confirmed' || bookingStatus === 'checked_in') return 'occupied';
  if (roomStatus === 'maintenance') return 'out-of-order';
  if (hkStatus === 'completed') return 'clean';
  if (hkStatus) return 'dirty'; // pending | assigned | in_progress
  return 'clean';
}

export async function GET(req: NextRequest) {
  try {
    const token = await getToken({ req, secret: process.env.NEXTAUTH_SECRET });
    if (!token) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { searchParams } = new URL(req.url);
    const hotelId = searchParams.get('hotel_id') || (token as any).hotel_id;
    if (!hotelId) return NextResponse.json({ error: 'hotel_id is required' }, { status: 400 });
    if (!isAuthorized(token, hotelId)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

    const result = await db.tenantQuery(
      hotelId,
      `SELECT
         r.id, r.room_number, rt.name AS room_type, r.status AS room_status,
         hk.id AS hk_id, hk.status AS hk_status, hk.assigned_to, hk.notes, hk.completed_at, hk.requested_at,
         (SELECT b.status FROM bookings b
          WHERE b.room_id = r.id AND b.hotel_id = r.hotel_id
            AND b.status IN ('confirmed', 'checked_in')
            AND b.check_out >= CURRENT_DATE
          ORDER BY b.check_in DESC LIMIT 1) AS booking_status
       FROM rooms r
       JOIN room_types rt ON rt.id = r.room_type_id AND rt.hotel_id = r.hotel_id
       LEFT JOIN LATERAL (
         SELECT * FROM housekeeping_tasks h
         WHERE h.room_id = r.id AND h.hotel_id = r.hotel_id
         ORDER BY h.created_at DESC LIMIT 1
       ) hk ON true
       WHERE r.hotel_id = $1
       ORDER BY r.room_number ASC`,
      [hotelId]
    );

    const rooms = result.rows.map((row: any) => ({
      id: row.id,
      room_number: row.room_number,
      room_type: row.room_type,
      floor: 0,
      status: deriveRoomStatus(row.room_status, row.booking_status, row.hk_status),
      assigned_staff: row.assigned_to || null,
      cleaned_at: row.completed_at || null,
      inspected_at: null,
      inspected_by: null,
      inspection_approved: null,
      notes: row.notes || null,
    }));

    return NextResponse.json({ success: true, rooms });
  } catch (error: any) {
    console.error('[Journey Housekeeping GET Error]:', error);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const token = await getToken({ req, secret: process.env.NEXTAUTH_SECRET });
    if (!token) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await req.json();
    const { hotel_id, room_id, guest_id, conversation_id, task_type, notes, priority } = body;

    const hotelId = hotel_id || (token as any).hotel_id;
    if (!hotelId) return NextResponse.json({ error: 'hotel_id is required' }, { status: 400 });
    if (!isAuthorized(token, hotelId)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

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

async function resolveLatestHousekeepingTask(hotelId: string, roomId: string): Promise<string | null> {
  const res = await db.tenantQuery(
    hotelId,
    `SELECT id FROM housekeeping_tasks WHERE hotel_id = $1 AND room_id = $2 ORDER BY created_at DESC LIMIT 1`,
    [hotelId, roomId]
  );
  return res.rows[0]?.id || null;
}

export async function PATCH(req: NextRequest) {
  try {
    const token = await getToken({ req, secret: process.env.NEXTAUTH_SECRET });
    if (!token) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await req.json();
    const { hotel_id, action, room_id, staff_id } = body;
    const hotelId = hotel_id || (token as any).hotel_id;
    if (!hotelId) return NextResponse.json({ error: 'hotel_id is required' }, { status: 400 });
    if (!isAuthorized(token, hotelId)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

    if (!room_id) return NextResponse.json({ error: 'room_id is required' }, { status: 400 });

    // Ensure a housekeeping task exists for the room so actions can mutate it.
    let taskId = await resolveLatestHousekeepingTask(hotelId, room_id);
    if (!taskId) {
      const created = await db.tenantQuery(
        hotelId,
        `INSERT INTO housekeeping_tasks (hotel_id, room_id, task_type, priority, status, notes)
         VALUES ($1, $2, 'cleaning', 'medium', 'pending', 'Auto-created via dashboard')
         RETURNING id`,
        [hotelId, room_id]
      );
      taskId = created.rows[0].id;
    }

    if (!taskId) {
      return NextResponse.json({ error: 'Failed to resolve or create housekeeping task' }, { status: 400 });
    }

    switch (action) {
      case 'assign': {
        if (!staff_id) return NextResponse.json({ error: 'staff_id is required' }, { status: 400 });
        await db.tenantQuery(
          hotelId,
          `UPDATE housekeeping_tasks SET assigned_to = $1, status = CASE WHEN status = 'pending' THEN 'assigned' ELSE status END, updated_at = CURRENT_TIMESTAMP WHERE id = $2`,
          [staff_id, taskId]
        );
        await relaySocketEvent(hotelId, 'pipeline', { type: 'housekeeping_task_updated', taskId, status: 'assigned' });
        break;
      }
      case 'complete':
        await updateTaskStatus(taskId, 'housekeeping_tasks', 'completed');
        break;
      case 'inspect':
        await updateTaskStatus(taskId, 'housekeeping_tasks', 'completed', 'Inspected by staff');
        break;
      case 'approve':
        await updateTaskStatus(taskId, 'housekeeping_tasks', 'completed', 'Approved');
        break;
      case 'reject':
        await updateTaskStatus(taskId, 'housekeeping_tasks', 'cancelled', 'Rejected');
        break;
      default:
        return NextResponse.json({ error: `Unknown action: ${action}` }, { status: 400 });
    }

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error('[Journey Housekeeping PATCH Error]:', error);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}
