import { NextResponse } from 'next/server';
import { db } from '@/lib/db/client';

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const hotelId = searchParams.get('hotel_id');
    const query = searchParams.get('q') || '';

    if (!hotelId) {
      return NextResponse.json({ error: 'hotel_id is required' }, { status: 400 });
    }

    if (query.trim().length === 0) {
      return NextResponse.json({
        success: true,
        results: { guests: [], bookings: [], conversations: [], rooms: [] },
      });
    }

    const ilikeQuery = `%${query}%`;

    // 1. Search Guests
    const guestsSearch = `
      SELECT id, name, email, phone 
      FROM guests 
      WHERE hotel_id = $1 AND (name ILIKE $2 OR email ILIKE $2 OR phone ILIKE $2)
      LIMIT 5
    `;
    const guestsRes = await db.tenantQuery(hotelId, guestsSearch, [hotelId, ilikeQuery]);

    // 2. Search Bookings
    const bookingsSearch = `
      SELECT id, booking_reference, check_in, check_out, status, total_amount 
      FROM bookings 
      WHERE hotel_id = $1 AND (booking_reference ILIKE $2)
      LIMIT 5
    `;
    const bookingsRes = await db.tenantQuery(hotelId, bookingsSearch, [hotelId, ilikeQuery]);

    // 3. Search Conversations (by guest name)
    const convSearch = `
      SELECT c.id, g.name as guest_name, c.status, c.platform, c.responder_mode
      FROM conversations c
      JOIN guests g ON c.guest_id = g.id
      WHERE c.hotel_id = $1 AND (g.name ILIKE $2 OR g.phone ILIKE $2)
      LIMIT 5
    `;
    const convRes = await db.tenantQuery(hotelId, convSearch, [hotelId, ilikeQuery]);

    // 4. Search Rooms (by room number)
    const roomsSearch = `
      SELECT r.id, r.room_number, r.status, rt.name as room_type_name
      FROM rooms r
      JOIN room_types rt ON r.room_type_id = rt.id
      WHERE r.hotel_id = $1 AND (r.room_number ILIKE $2)
      LIMIT 5
    `;
    const roomsRes = await db.tenantQuery(hotelId, roomsSearch, [hotelId, ilikeQuery]);

    return NextResponse.json({
      success: true,
      results: {
        guests: guestsRes.rows,
        bookings: bookingsRes.rows,
        conversations: convRes.rows,
        rooms: roomsRes.rows,
      },
    });

  } catch (error: any) {
    console.error('[GET Search Error]:', error);
    return NextResponse.json(
      { error: error.message || 'Internal Server Error' },
      { status: 500 }
    );
  }
}
