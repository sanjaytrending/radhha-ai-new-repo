import { NextResponse } from 'next/server';
import { db } from '@/lib/db/client';
import { calculateBookingPrice } from '@/lib/bookings';

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const hotelId = searchParams.get('hotel_id');
    const checkIn = searchParams.get('check_in');
    const checkOut = searchParams.get('check_out');
    const roomTypeId = searchParams.get('room_type_id') || null;

    if (!hotelId || !checkIn || !checkOut) {
      return NextResponse.json(
        { error: 'Bad Request: hotel_id, check_in, and check_out are required.' },
        { status: 400 }
      );
    }

    const inDate = new Date(checkIn);
    const outDate = new Date(checkOut);
    if (isNaN(inDate.getTime()) || isNaN(outDate.getTime()) || outDate <= inDate) {
      return NextResponse.json(
        { error: 'Bad Request: Invalid date range.' },
        { status: 400 }
      );
    }

    // Single highly optimized query to retrieve unbooked and unblocked rooms
    const query = `
      SELECT r.id, r.room_number, r.status as physical_status, rt.name as room_type_name, rt.base_price, rt.id as room_type_id
      FROM rooms r
      JOIN room_types rt ON r.room_type_id = rt.id
      WHERE r.hotel_id = $1
        AND ($2::UUID IS NULL OR r.room_type_id = $2)
        -- Exclude rooms physically offline for maintenance
        AND r.status != 'maintenance'
        -- Exclude rooms with active overlapping bookings
        AND NOT EXISTS (
          SELECT 1 FROM bookings b
          WHERE b.room_id = r.id
            AND b.status != 'cancelled'
            AND (b.check_in < $3 AND b.check_out > $4)
        )
        -- Exclude rooms with overlapping maintenance/cleaning blocks
        AND NOT EXISTS (
          SELECT 1 FROM room_blocks rb
          WHERE rb.room_id = r.id
            AND (rb.start_time < CAST($3 || ' 23:59:59' AS TIMESTAMP) AND rb.end_time > CAST($4 || ' 00:00:00' AS TIMESTAMP))
        )
      ORDER BY r.room_number ASC
    `;

    const result = await db.tenantQuery(hotelId, query, [
      hotelId,
      roomTypeId,
      checkOut, // check_in < checkOut
      checkIn,  // check_out > checkIn
    ]);

    // Compute exact pricing fields for each room option
    const availableRooms = [];
    for (const room of result.rows) {
      const pricing = await calculateBookingPrice(hotelId, room.room_type_id, checkIn, checkOut, 0);
      availableRooms.push({
        id: room.id,
        room_number: room.room_number,
        room_type_id: room.room_type_id,
        room_type_name: room.room_type_name,
        physical_status: room.physical_status,
        pricing: {
          subtotal: pricing.subtotal,
          tax_amount: pricing.taxAmount,
          discount_amount: pricing.discountAmount,
          total_amount: pricing.totalAmount,
          nights: pricing.nights,
        },
      });
    }

    return NextResponse.json({
      success: true,
      available_rooms: availableRooms,
    });

  } catch (error: any) {
    console.error('[GET Availability Route Error]:', error);
    return NextResponse.json(
      { error: error.message || 'Internal Server Error' },
      { status: 500 }
    );
  }
}
