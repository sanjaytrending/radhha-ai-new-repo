import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { db } from '@/lib/db/client';

/**
 * GET: Retrieves a unified list of reservations (internal bookings + OTA mappings + unassigned/conflicted OTA webhooks).
 */
export async function GET() {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !session.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { hotel_id: hotelId } = session.user as any;

    const query = `
      (
        SELECT b.id, b.hotel_id, b.guest_id, b.room_id, b.booking_reference, b.check_in::text, b.check_out::text, 
               b.status, b.subtotal, b.tax_amount, b.discount_amount, b.total_amount, b.payment_status, 
               b.source, b.created_at, g.name as guest_name, g.phone as guest_phone, g.email as guest_email, 
               r.room_number, cb.provider, cb.ota_booking_id, cb.ota_confirmation_code, cb.sync_status AS ota_sync_status,
               cb.ota_commission, cb.ota_total_amount, cb.ota_currency
        FROM bookings b
        JOIN guests g ON b.guest_id = g.id
        JOIN rooms r ON b.room_id = r.id
        LEFT JOIN channel_bookings cb ON b.id = cb.booking_id
        WHERE b.hotel_id = $1
      )
      UNION ALL
      (
        SELECT cb.id, cb.hotel_id, NULL::uuid AS guest_id, NULL::uuid AS room_id, NULL::varchar AS booking_reference, cb.ota_check_in::text AS check_in, cb.ota_check_out::text AS check_out,
               'failed'::varchar AS status, NULL::decimal AS subtotal, NULL::decimal AS tax_amount, NULL::decimal AS discount_amount, cb.ota_total_amount AS total_amount, 'pending'::varchar AS payment_status,
               'ota'::varchar AS source, cb.created_at, cb.ota_guest_name AS guest_name, cb.ota_guest_phone AS guest_phone, cb.ota_guest_email AS guest_email,
               'UNASSIGNED'::varchar AS room_number, cb.provider, cb.ota_booking_id, cb.ota_confirmation_code, cb.sync_status AS ota_sync_status,
               cb.ota_commission, cb.ota_total_amount, cb.ota_currency
        FROM channel_bookings cb
        WHERE cb.hotel_id = $1 AND cb.booking_id IS NULL
      )
      ORDER BY created_at DESC
    `;
    
    const result = await db.tenantQuery(hotelId, query, [hotelId]);

    return NextResponse.json({
      success: true,
      bookings: result.rows,
    });
  } catch (error: any) {
    console.error('[GET Unified Reservations List Error]:', error);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}
