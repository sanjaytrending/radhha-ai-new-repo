import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { db } from '@/lib/db/client';
import { verifyPaymentSignature } from '@/lib/payments/razorpay';
import { writeAuditLog } from '@/lib/security/audit';
import { relaySocketEvent } from '@/lib/socket/relay';
import { notifyPaymentReceived } from '@/lib/notifications';

/**
 * POST /api/payments/verify
 * Validates Razorpay payment signature and updates booking/payment status.
 */
export async function POST(req: Request) {
  const ipAddress = req.headers.get('x-forwarded-for') || '0.0.0.0';
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { hotel_id: sessionHotelId, id: staffId } = session.user as any;
    const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = await req.json();

    if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
      return NextResponse.json({ error: 'Missing signature parameters.' }, { status: 400 });
    }

    // 1. Verify Signature
    const isSignatureValid = verifyPaymentSignature(
      razorpay_order_id,
      razorpay_payment_id,
      razorpay_signature
    );

    if (!isSignatureValid) {
      return NextResponse.json({ error: 'Payment signature validation failed.' }, { status: 400 });
    }

    // 2. Fetch payment row matching order
    const payRes = await db.tenantQuery(
      sessionHotelId,
      `SELECT id, hotel_id, booking_id, amount, status FROM payments WHERE razorpay_order_id = $1`,
      [razorpay_order_id]
    );

    if (payRes.rowCount === 0) {
      return NextResponse.json({ error: 'Payment reference order not found.' }, { status: 404 });
    }

    const payment = payRes.rows[0];

    // Tenant isolation
    if (payment.hotel_id !== sessionHotelId) {
      return NextResponse.json({ error: 'Forbidden: Cross-tenant access denied.' }, { status: 403 });
    }

    if (payment.status === 'captured') {
      return NextResponse.json({ success: true, message: 'Payment already processed.' });
    }

    // 3. Update database inside transaction
    const pgClient = await db.getClient();
    try {
      await pgClient.query('BEGIN');
      await pgClient.query("SELECT set_config('app.current_hotel_id', $1, true)", [payment.hotel_id]);

      // Update payment
      await pgClient.query(
        `UPDATE payments 
         SET status = 'captured', razorpay_payment_id = $1, razorpay_signature = $2 
         WHERE id = $3`,
        [razorpay_payment_id, razorpay_signature, payment.id]
      );

      // Update booking
      await pgClient.query(
        `UPDATE bookings 
         SET payment_status = 'paid', status = 'confirmed' 
         WHERE id = $1`,
        [payment.booking_id]
      );

      await pgClient.query('COMMIT');
    } catch (err) {
      await pgClient.query('ROLLBACK');
      throw err;
    } finally {
      pgClient.release();
    }

    // Fetch guest details for notification
    const guestRes = await db.tenantQuery(
      payment.hotel_id,
      `SELECT g.name FROM bookings b JOIN guests g ON b.guest_id = g.id WHERE b.id = $1`,
      [payment.booking_id]
    );
    const guestName = guestRes.rows[0]?.name || 'Guest';

    // Audit Log
    writeAuditLog(
      staffId,
      payment.hotel_id,
      'PAYMENT_CAPTURED',
      'payments',
      payment.id,
      null,
      ipAddress,
      null,
      { razorpay_payment_id }
    );

    // Wire Notification
    await notifyPaymentReceived(
      payment.hotel_id,
      guestName,
      payment.amount.toString(),
      'INR',
      payment.id
    );

    // Relay Socket Event
    await relaySocketEvent(payment.hotel_id, 'booking_updated', {
      booking_id: payment.booking_id,
      payment_status: 'paid',
      status: 'confirmed',
    });

    return NextResponse.json({ success: true, message: 'Payment verified and updated.' });

  } catch (error: any) {
    console.error('[POST /payments/verify Error]:', error);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}
