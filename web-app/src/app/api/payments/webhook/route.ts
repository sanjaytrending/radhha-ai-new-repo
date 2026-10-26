import { NextResponse } from 'next/server';
import { db } from '@/lib/db/client';
import { verifyWebhookSignature } from '@/lib/payments/razorpay';
import { writeAuditLog } from '@/lib/security/audit';
import { relaySocketEvent } from '@/lib/socket/relay';
import { notifyPaymentReceived } from '@/lib/notifications';
import { enqueueBackgroundJob } from '@/lib/jobs/worker';
import { createEmailLogEntry } from '@/lib/email/email';

/**
 * POST /api/payments/webhook
 * Processes Razorpay webhooks asynchronously and idempotently.
 */
export async function POST(req: Request) {
  const ipAddress = req.headers.get('x-forwarded-for') || '127.0.0.1';
  try {
    const rawBody = await req.clone().text();
    const signature = req.headers.get('x-razorpay-signature');
    const eventId = req.headers.get('x-razorpay-event-id') || '';
    const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET;

    if (!webhookSecret || webhookSecret.trim().length === 0) {
      return NextResponse.json({ error: 'Razorpay webhook secret is not configured on server.' }, { status: 500 });
    }

    if (!signature) {
      return NextResponse.json({ error: 'Missing x-razorpay-signature header.' }, { status: 400 });
    }

    // 1. Verify webhook HMAC signature
    let isValid = false;
    try {
      isValid = verifyWebhookSignature(rawBody, signature);
    } catch (err: any) {
      console.error('[Razorpay Webhook Signature Check Exception]:', err.message);
      return NextResponse.json({ error: 'Webhook signature validation failed.' }, { status: 400 });
    }

    if (!isValid) {
      return NextResponse.json({ error: 'Invalid webhook signature.' }, { status: 400 });
    }

    const payload = JSON.parse(rawBody);
    const eventName = payload.event; // 'payment.captured' | 'payment.failed' | 'refund.created'

    console.log(`[Razorpay Webhook Received] Event: ${eventName}, ID: ${eventId}`);

    // 2. Webhook Idempotency Check (prevent duplicate delivery processing)
    if (eventId) {
      const duplicateRes = await db.query(
        `SELECT 1 FROM payment_webhook_events WHERE event_id = $1`,
        [eventId]
      );
      if (duplicateRes.rowCount && duplicateRes.rowCount > 0) {
        console.log(`[Razorpay Webhook Replay Protection] Duplicate event bypassed: ${eventId}`);
        return NextResponse.json({ success: true, message: 'Event already processed.' });
      }
    }

    // Process specific events
    if (eventName === 'payment.captured') {
      const entity = payload.payload.payment.entity;
      const orderId = entity.order_id;
      const paymentId = entity.id;
      const amount = entity.amount / 100;
      const method = entity.method;

      // Update Database
      const payRes = await db.query(
        `SELECT * FROM get_payment_by_order_id($1)`,
        [orderId]
      );

      if (payRes.rowCount && payRes.rowCount > 0) {
        const payment = payRes.rows[0];

        if (payment.status !== 'captured') {
          const pgClient = await db.getClient();
          try {
            await pgClient.query('BEGIN');
            await pgClient.query("SELECT set_config('app.current_hotel_id', $1, true)", [payment.hotel_id]);

            // Update payment
            await pgClient.query(
              `UPDATE payments 
               SET status = 'captured', razorpay_payment_id = $1, method = $2, metadata = metadata || $3::jsonb
               WHERE id = $4`,
              [paymentId, method, JSON.stringify(entity), payment.id]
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

          // Fetch full guest, hotel and payment details for receipt email
          const detailsQuery = `
            SELECT g.name as guest_name, g.email as guest_email, b.booking_reference, h.name as hotel_name, p.method, p.amount
            FROM bookings b
            JOIN guests g ON b.guest_id = g.id
            JOIN hotels h ON b.hotel_id = h.id
            JOIN payments p ON p.booking_id = b.id
            WHERE b.id = $1 AND p.razorpay_payment_id = $2
            LIMIT 1
          `;
          const detailsRes = await db.tenantQuery(payment.hotel_id, detailsQuery, [payment.booking_id, paymentId]);
          
          let guestName = 'Guest';
          if (detailsRes.rowCount && detailsRes.rowCount > 0) {
            const details = detailsRes.rows[0];
            guestName = details.guest_name || 'Guest';
            
            // Queue payment receipt email job asynchronously
            if (details.guest_email) {
              const receiptSubject = `Payment Receipt — Booking ${details.booking_reference}`;
              const receiptLogId = await createEmailLogEntry(payment.hotel_id, details.guest_email, receiptSubject);

              await enqueueBackgroundJob(payment.hotel_id, 'send_email', {
                emailType: 'payment_receipt',
                recipient: details.guest_email,
                payload: {
                  guestName: details.guest_name || 'Guest',
                  hotelName: details.hotel_name,
                  bookingRef: details.booking_reference,
                  paymentId: paymentId,
                  amount: details.amount.toString(),
                  currency: 'INR',
                  method: details.method || 'Razorpay',
                  date: new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' }),
                },
                logId: receiptLogId
              }).catch((jobErr) => {
                console.error('[Queue Payment Receipt Job Error]:', jobErr);
              });
            }
          }

          // Audit Log
          writeAuditLog(
            null,
            payment.hotel_id,
            'PAYMENT_CAPTURED_WEBHOOK',
            'payments',
            payment.id,
            null,
            ipAddress,
            null,
            { razorpay_payment_id: paymentId, source: 'webhook' }
          );

          // Wire Notification
          await notifyPaymentReceived(
            payment.hotel_id,
            guestName,
            amount.toString(),
            'INR',
            payment.id
          );

          // Broadcast realtime updates
          await relaySocketEvent(payment.hotel_id, 'booking_updated', {
            booking_id: payment.booking_id,
            payment_status: 'paid',
            status: 'confirmed',
          });
        }
      }
    } else if (eventName === 'payment.failed') {
      const entity = payload.payload.payment.entity;
      const orderId = entity.order_id;
      const paymentId = entity.id;

      // Update Database
      const payRes = await db.query(
        `SELECT * FROM get_payment_by_order_id($1)`,
        [orderId]
      );

      if (payRes.rowCount && payRes.rowCount > 0) {
        const payment = payRes.rows[0];

        const pgClient = await db.getClient();
        try {
          await pgClient.query('BEGIN');
          await pgClient.query("SELECT set_config('app.current_hotel_id', $1, true)", [payment.hotel_id]);

          await pgClient.query(
            `UPDATE payments 
             SET status = 'failed', razorpay_payment_id = $1, metadata = metadata || $2::jsonb
             WHERE id = $3`,
            [paymentId, JSON.stringify(entity), payment.id]
          );

          await pgClient.query(
            `UPDATE bookings 
             SET payment_status = 'failed' 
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
          null,
          payment.hotel_id,
          'PAYMENT_FAILED_WEBHOOK',
          'payments',
          payment.id,
          null,
          ipAddress,
          null,
          { razorpay_payment_id: paymentId, source: 'webhook' }
        );

        // Broadcast realtime updates
        await relaySocketEvent(payment.hotel_id, 'booking_updated', {
          booking_id: payment.booking_id,
          payment_status: 'failed',
        });
      }
    }

    // Save Event ID to prevent future duplicate processing
    if (eventId) {
      await db.query(
        `INSERT INTO payment_webhook_events (event_id, event_type, payload) 
         VALUES ($1, $2, $3)
         ON CONFLICT (event_id) DO NOTHING`,
        [eventId, eventName, JSON.stringify(payload)]
      );
    }

    return NextResponse.json({ success: true, message: 'Webhook event processed.' });

  } catch (error: any) {
    console.error('[POST /payments/webhook Error]:', error);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}
