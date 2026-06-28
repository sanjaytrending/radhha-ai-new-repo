import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { db } from '@/lib/db/client';
import { createPaymentOrder } from '@/lib/payments/razorpay';
import { writeAuditLog } from '@/lib/security/audit';

/**
 * POST /api/payments/order
 * Creates a Razorpay payment order for a booking.
 * Requires authenticated session. Amount derived from booking record (never from client).
 */
export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { hotel_id: sessionHotelId, id: staffId, role: userRole } = session.user as any;
    const body = await req.json();
    const { booking_id, currency = 'INR' } = body;

    if (!booking_id) {
      return NextResponse.json({ error: 'booking_id is required.' }, { status: 400 });
    }

    // Fetch booking from DB — do NOT accept amount from client
    const bookingRes = await db.tenantQuery(
      sessionHotelId,
      `SELECT b.id, b.hotel_id, b.total_amount, b.payment_status, 
              g.name as guest_name, g.email as guest_email
       FROM bookings b
       JOIN guests g ON b.guest_id = g.id
       WHERE b.id = $1`,
      [booking_id]
    );

    if (bookingRes.rowCount === 0) {
      return NextResponse.json({ error: 'Booking not found.' }, { status: 404 });
    }

    const booking = bookingRes.rows[0];

    // Tenant isolation
    if (userRole !== 'Super Admin' && booking.hotel_id !== sessionHotelId) {
      return NextResponse.json({ error: 'Forbidden: Cross-tenant access denied.' }, { status: 403 });
    }

    if (booking.payment_status === 'paid' || booking.payment_status === 'Paid') {
      return NextResponse.json({ error: 'This booking is already paid.' }, { status: 409 });
    }

    // Convert to paise (1 INR = 100 paise)
    const amountInPaise = Math.round(parseFloat(booking.total_amount) * 100);

    const order = await createPaymentOrder(booking_id, amountInPaise, currency, {
      hotel_id: booking.hotel_id,
      guest_name: booking.guest_name || '',
    });

    // Store order reference in payments table
    await db.tenantQuery(
      booking.hotel_id,
      `INSERT INTO payments (hotel_id, booking_id, razorpay_order_id, amount, currency, status)
       VALUES ($1, $2, $3, $4, $5, 'created')
       ON CONFLICT (razorpay_order_id) DO NOTHING`,
      [booking.hotel_id, booking_id, order.orderId, parseFloat(booking.total_amount), currency]
    );

    writeAuditLog(
      staffId,
      booking.hotel_id,
      'PAYMENT_ORDER_CREATED',
      'payments',
      order.orderId,
      null,
      null,
      null,
      { booking_id, amount: booking.total_amount, currency }
    );

    return NextResponse.json({
      success: true,
      order_id: order.orderId,
      amount: order.amount,
      currency: order.currency,
      key_id: order.keyId,
      guest_name: booking.guest_name,
      guest_email: booking.guest_email,
    });

  } catch (error: any) {
    console.error('[POST /payments/order Error]:', error);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}
