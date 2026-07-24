import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { db } from '@/lib/db/client';
import { verifyPaymentSignature } from '@/lib/payments/razorpay';
import { writeAuditLog } from '@/lib/security/audit';
import { relaySocketEvent } from '@/lib/socket/relay';
import { notifyPaymentReceived } from '@/lib/notifications';
import { enqueueBackgroundJob } from '@/lib/jobs/worker';
import { sendPaymentConfirmation } from '@/lib/payments/notifications';
import { createEmailLogEntry } from '@/lib/email/email';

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
      `SELECT id, hotel_id, booking_id, amount, status, method FROM payments WHERE razorpay_order_id = $1`,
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

    // Fetch guest + booking + hotel details for guest-facing receipt
    const detailRes = await db.tenantQuery(
      payment.hotel_id,
      `SELECT g.name, g.phone, g.email, b.booking_reference, h.name as hotel_name
       FROM bookings b
       JOIN guests g ON b.guest_id = g.id
       JOIN hotels h ON h.id = b.hotel_id
       WHERE b.id = $1`,
      [payment.booking_id]
    );
    const detail = detailRes.rows[0];
    const guestName = detail?.name || 'Guest';
    const guestPhone = detail?.phone;
    const guestEmail = detail?.email;
    const bookingRef = detail?.booking_reference || payment.id;
    const hotelName = detail?.hotel_name || 'Hotel';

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

    // Staff dashboard notification (retained for staff visibility)
    await notifyPaymentReceived(
      payment.hotel_id,
      guestName,
      payment.amount.toString(),
      'INR',
      payment.id
    );

    // Guest-facing receipt: WhatsApp confirmation (fire-and-forget)
    if (guestPhone) {
      (async () => {
        try {
          const convRes = await db.tenantQuery(
            payment.hotel_id,
            `SELECT id FROM conversations WHERE hotel_id = $1 AND guest_id = (SELECT guest_id FROM bookings WHERE id = $2) AND platform = 'whatsapp' LIMIT 1`,
            [payment.hotel_id, payment.booking_id]
          );
          let conversationId: string | null = null;
          if (convRes.rowCount && convRes.rowCount > 0) {
            conversationId = convRes.rows[0].id;
          } else {
            const createConv = await db.tenantQuery(
              payment.hotel_id,
              "INSERT INTO conversations (hotel_id, guest_id, platform, status, responder_mode) SELECT $1, guest_id, 'whatsapp', 'active', 'ai' FROM bookings WHERE id = $2 RETURNING id",
              [payment.hotel_id, payment.booking_id]
            );
            conversationId = createConv.rows[0]?.id || null;
          }
          if (conversationId) {
            await sendPaymentConfirmation(
              payment.hotel_id,
              conversationId,
              guestPhone,
              bookingRef,
              parseFloat(payment.amount),
              razorpay_payment_id
            );
          }
        } catch (waErr: any) {
          console.error('[Post Capture WhatsApp Receipt Failed]:', waErr);
        }
      })();
    }

    // Guest-facing receipt: email (queued to background worker)
    if (guestEmail) {
      (async () => {
        try {
          const receiptLogId = await createEmailLogEntry(
            payment.hotel_id,
            guestEmail,
            `Payment Receipt — Booking ${bookingRef}`
          );
          await enqueueBackgroundJob(payment.hotel_id, 'send_email', {
            emailType: 'payment_receipt',
            recipient: guestEmail,
            payload: {
              guestName,
              hotelName,
              bookingRef,
              paymentId: razorpay_payment_id,
              amount: payment.amount.toString(),
              currency: 'INR',
              method: payment.method || 'Razorpay',
              date: new Date().toISOString(),
            },
            logId: receiptLogId,
          });
        } catch (emailErr: any) {
          console.error('[Post Capture Email Receipt Failed]:', emailErr);
        }
      })();
    }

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
