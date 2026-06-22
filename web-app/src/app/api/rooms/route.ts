import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '../auth/[...nextauth]/route';
import { db } from '@/lib/db/client';

export async function GET(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !session.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { hotel_id: sessionHotelId, role: userRole } = session.user as any;

    // Super Admin may specify hotel_id; others use session hotel
    const { searchParams } = new URL(req.url);
    const hotelId = userRole === 'Super Admin'
      ? (searchParams.get('hotel_id') || sessionHotelId)
      : sessionHotelId;

    const query = `
      SELECT r.id, r.hotel_id, r.room_number, r.room_type_id, r.status, rt.name as room_type_name, rt.base_price
      FROM rooms r
      JOIN room_types rt ON r.room_type_id = rt.id
      WHERE r.hotel_id = $1
      ORDER BY r.room_number ASC
    `;
    const result = await db.query(query, [hotelId]);

    return NextResponse.json({
      success: true,
      rooms: result.rows,
    });
  } catch (error: any) {
    console.error('[GET Rooms Error]:', error);
    return NextResponse.json(
      { error: error.message || 'Internal Server Error' },
      { status: 500 }
    );
  }
}
