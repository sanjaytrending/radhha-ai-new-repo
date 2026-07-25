import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { db } from '@/lib/db/client';

/**
 * POST /api/admin/seed-rooms
 * Seeds rooms for the authenticated hotel admin's hotel.
 * This is a one-time setup endpoint for hotels that have room types but no rooms.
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
    const { rooms, fix_room_type } = body;

    const results: any[] = [];

    // Fix corrupted room type if requested
    if (fix_room_type) {
      const { id, name, base_price, capacity } = fix_room_type;
      const fixRes = await db.tenantQuery(hotelId,
        `UPDATE room_types SET name = $1, base_price = $2, capacity = $3 WHERE id = $4 AND hotel_id = $5 RETURNING id, name, base_price`,
        [name, base_price, capacity || 2, id, hotelId]
      );
      results.push({ action: 'fix_room_type', result: fixRes.rows[0] || 'not_found' });
    }

    // Seed rooms
    if (rooms && Array.isArray(rooms)) {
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
            action: 'seed_room',
            room_number: room.room_number,
            result: insertRes.rows[0] || 'already_exists'
          });
        } catch (err: any) {
          results.push({
            action: 'seed_room',
            room_number: room.room_number,
            error: err.message
          });
        }
      }
    }

    return NextResponse.json({ success: true, results });
  } catch (error: any) {
    console.error('[POST seed-rooms Error]:', error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
