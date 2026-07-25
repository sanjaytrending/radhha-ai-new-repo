import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { db } from '@/lib/db/client';

/**
 * POST /api/setup/seed-rooms
 * Seeds rooms for the authenticated hotel admin's hotel.
 * One-time setup for hotels that have room types but no rooms configured.
 */
export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !session.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { hotel_id: hotelId, role } = session.user as any;
    if (!['Hotel Admin', 'Manager', 'Super Admin'].includes(role)) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const body = await req.json();
    const { rooms } = body;

    if (!rooms || !Array.isArray(rooms) || rooms.length === 0) {
      return NextResponse.json({ error: 'rooms array is required' }, { status: 400 });
    }

    const results: any[] = [];
    for (const room of rooms) {
      try {
        const insertRes = await db.tenantQuery(hotelId,
          `INSERT INTO rooms (hotel_id, room_number, room_type_id, status)
           VALUES ($1, $2, $3, $4)
           ON CONFLICT (hotel_id, room_number) DO NOTHING
           RETURNING id, room_number, status`,
          [hotelId, room.room_number, room.room_type_id, room.status || 'available']
        );
        results.push({
          room_number: room.room_number,
          result: insertRes.rows[0] || 'already_exists'
        });
      } catch (err: any) {
        results.push({ room_number: room.room_number, error: err.message });
      }
    }

    return NextResponse.json({ success: true, results });
  } catch (error: any) {
    console.error('[POST setup/seed-rooms Error]:', error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
