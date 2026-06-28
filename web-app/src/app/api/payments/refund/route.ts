import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { db } from '@/lib/db/client';
import { initiateRefund } from '@/lib/payments/razorpay';
import { writeAuditLog } from '@/lib/security/audit';
import { relaySocketEvent } from '@/lib/socket/relay';

/**
 * POST /api/payments/refund
 * Initiates refund for a booking payment.
 * Restricts to Admin/Manager roles only.
 */
export async function POST(req: Request) {
  const ipAddress = req.headers.get('x-forwarded-for') || '0.0.0.0';
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { hotel_id: sessionHotelId, role: userRole, id: staffId } = session.user as any;

    // RBAC Authorization Validation
    const isAuthorized = ['Super Admin', 'Hotel Admin', 'Manager'].includes(userRole);
    if (!isAuthorized) {
      return NextResponse.json(
        { error: 'Forbidden: Access restricted to Managers and Admins.' },
        { status: 403 }
      );
    }

    const { payment_id, amount_in_paise, reason = 'customer_request' } = await req.json();

    if (!payment_id || !amount_in_paise) {
      return NextResponse.json({ error: 'payment_id and amount_in_paise are required.' }, { status: 400 });
    }

    // Fetch the payment row
    const payRes = await db.tenantQuery(
      sessionHotelId,
      `SELECT id, hotel_id, booking_id, razorpay_payment_id, amount, status FROM payments WHERE id = $1`,
      [payment_id]
    );

    if (payRes.rowCount === 0) {
      return NextResponse.json({ error: 'Payment record not found.' }, { status: 404 });
    }

    const payment = payRes.rows[0];

    // Tenant isolation
    if (payment.hotel_id !== sessionHotelId) {
      return NextResponse.json({ error: 'Forbidden: Cross-tenant access denied.' }, { status: 403 });
    }

    if (payment.status !== 'captured') {
      return NextResponse.json(
        { error: 'Cannot refund a payment that is not captured/paid.' },
        { status: 400 }
      );
    }

    if (!payment.razorpay_payment_id) {
      return NextResponse.json(
        { error: 'Missing Razorpay payment reference ID.' },
        { status: 400 }
      );
    }

    // 1. Trigger refund via Razorpay API
    const refund = await initiateRefund(payment.razorpay_payment_id, amount_in_paise, reason);

    // 2. Perform DB Updates
    const pgClient = await db.getClient();
    const refundAmountDecimal = amount_in_paise / 100;
    try {
      await pgClient.query('BEGIN');
      await pgClient.query("SELECT set_config('app.current_hotel_id', $1, true)", [payment.hotel_id]);

      // Update payment
      await pgClient.query(
        `UPDATE payments 
         SET status = 'refunded', refund_id = $1, refund_amount = $2, refund_reason = $3, refunded_at = CURRENT_TIMESTAMP
         WHERE id = $4`,
        [refund.refundId, refundAmountDecimal, reason, payment.id]
      );

      // Update booking
      await pgClient.query(
        `UPDATE bookings 
         SET payment_status = 'refunded', status = 'cancelled' 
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

    // Audit Log
    writeAuditLog(
      staffId,
      payment.hotel_id,
      'PAYMENT_REFUNDED',
      'payments',
      payment.id,
      null,
      ipAddress,
      null,
      { refund_id: refund.refundId, amount: refundAmountDecimal }
    );

    // Relay Socket Event
    await relaySocketEvent(payment.hotel_id, 'booking_updated', {
      booking_id: payment.booking_id,
      payment_status: 'refunded',
      status: 'cancelled',
    });

    return NextResponse.json({
      success: true,
      message: 'Refund completed successfully.',
      refund_id: refund.refundId,
      amount: refundAmountDecimal,
    });

  } catch (error: any) {
    console.error('[POST /payments/refund Error]:', error);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}
