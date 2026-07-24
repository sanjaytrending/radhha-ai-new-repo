import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { z } from 'zod';
import { db, runWithRetry } from '@/lib/db/client';
import { logger } from '@/lib/logger';
import { 
  generateBookingReference, 
  logBookingHistory, 
  logAnalyticsEvent,
  calculatePricingDetails
} from '@/lib/bookings';
import { relaySocketEvent } from '@/lib/socket/relay';
import { sendWhatsAppMessage } from '@/lib/whatsapp/api';
import { notifyBookingCreated } from '@/lib/notifications';
import { enqueueBackgroundJob } from '@/lib/jobs/worker';
import { createEmailLogEntry } from '@/lib/email/email';
import { triggerOutboundSync } from '@/lib/channel-manager/sync';
import { createPaymentLink } from '@/lib/payments/links';
import { sendPaymentRequest } from '@/lib/payments/notifications';

const uuidRegex = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

// Booking creation validation schema (inline — allows guest_id to be optional)
const createBookingSchema = z.object({
  room_id: z.string().regex(uuidRegex, { message: 'room_id must be a valid UUID.' }),
  check_in: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, { message: 'check_in must be YYYY-MM-DD.' }),
  check_out: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, { message: 'check_out must be YYYY-MM-DD.' }),
  discount_amount: z.coerce.number().nonnegative({ message: 'discount_amount cannot be negative.' }).optional(),
  source: z.enum(['website', 'whatsapp', 'staff', 'walk_in', 'phone_call', 'ota']).optional(),
  guest_id: z.string().regex(uuidRegex).optional(),
  guest_name: z.string().max(255).optional(),
  guest_phone: z.string().max(30).optional(),
  guest_email: z.string().email().max(255).optional(),
  status: z.enum(['pending', 'confirmed', 'cancelled', 'checked_in', 'checked_out']).optional(),
});



export async function GET() {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !session.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { hotel_id: hotelId } = session.user as any;

    const query = `
      SELECT b.id, b.hotel_id, b.guest_id, b.room_id, b.booking_reference, b.check_in, b.check_out, 
             b.status, b.subtotal, b.tax_amount, b.discount_amount, b.total_amount, b.payment_status, 
             b.source, b.created_at, g.name as guest_name, g.phone as guest_phone, g.email as guest_email, r.room_number
      FROM bookings b
      JOIN guests g ON b.guest_id = g.id
      JOIN rooms r ON b.room_id = r.id
      WHERE b.hotel_id = $1
      ORDER BY b.created_at DESC
    `;
    const result = await db.tenantQuery(hotelId, query, [hotelId]);

    return NextResponse.json({
      success: true,
      bookings: result.rows,
    });

  } catch (error: any) {
    console.error('[GET Bookings List Error]:', error);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}


/**
 * POST: Transactional booking creation with pessimistic row locking.
 */
export async function POST(req: Request) {
  console.log('[BOOKING DEBUG] POST /api/bookings called');
  let pgClient: any = null;
  try {
    // --- Authentication: require valid session ---
    const session = await getServerSession(authOptions);
    if (!session || !session.user) {
      console.log('[BOOKING DEBUG] Unauthorized request');
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id: staffUserId, hotel_id: sessionHotelId } = session.user as any;
    const body = await req.json();
    console.log('[BOOKING DEBUG] Request body parsed:', body);

    // --- Zod Validation ---
    const validation = createBookingSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json(
        { error: 'Validation failed', details: validation.error.flatten().fieldErrors },
        { status: 400 }
      );
    }

    const {
      room_id,
      check_in,
      check_out,
      discount_amount,
      source,
      guest_id,
      guest_name,
      guest_phone,
      guest_email,
      status,
    } = validation.data;

    const hotel_id = sessionHotelId;
    const payment_method = body.payment_method;
    const amount_paid = body.amount_paid;
    const transaction_id = body.transaction_id;

    // 1. Optimized combined Room & Price metadata query (outside transaction)
    const roomMetadataQuery = `
      SELECT r.room_type_id, r.room_number, rt.base_price 
      FROM rooms r
      JOIN room_types rt ON r.room_type_id = rt.id
      WHERE r.id = $1 AND r.hotel_id = $2
    `;
    const roomRes = await db.tenantQuery(hotel_id, roomMetadataQuery, [room_id, hotel_id]);
    if (roomRes.rowCount === 0) {
      console.log('[BOOKING DEBUG] Room not found:', room_id);
      return NextResponse.json({ error: 'Room not found.' }, { status: 404 });
    }
    const { room_type_id, room_number, base_price } = roomRes.rows[0];
    console.log('[BOOKING DEBUG] Room metadata resolved room_number:', room_number, 'base_price:', base_price);

    // Compute pricing details using shared utility
    let pricing;
    try {
      pricing = calculatePricingDetails(parseFloat(base_price), check_in, check_out, discount_amount ?? 0);
      console.log('[BOOKING DEBUG] Pricing calculated:', pricing);
    } catch (err: any) {
      console.log('[BOOKING DEBUG] Pricing calculation failed:', err.message);
      return NextResponse.json({ error: err.message }, { status: 400 });
    }

    console.log('[BOOKING DEBUG] Acquiring database client...');
    pgClient = await db.getClient();
    console.log('[BOOKING DEBUG] Database client acquired. Beginning transaction...');
    // Start database transaction
    await pgClient.query('BEGIN');

    // Enable Row-Level Security tenant parameter
    await pgClient.query("SELECT set_config('app.current_hotel_id', $1, true)", [hotel_id]);

    // 2. Optimized unified Availability & Blocks lock query (1 database round-trip)
    // 2. Lock the room row explicitly to serialize concurrent bookings
    const lockRes = await pgClient.query(
      `SELECT id FROM rooms WHERE id = $1 AND hotel_id = $2 FOR UPDATE`,
      [room_id, hotel_id]
    );
    if (lockRes.rowCount === 0) {
      await pgClient.query('ROLLBACK');
      pgClient.release();
      pgClient = null;
      return NextResponse.json({ error: 'Room not found.' }, { status: 404 });
    }

    // 2b. Now check active bookings (running as a separate query under a fresh snapshot)
    const bookingCheckRes = await pgClient.query(`
      SELECT booking_reference 
      FROM bookings 
      WHERE hotel_id = $1 
        AND room_id = $2 
        AND status != 'cancelled'
        AND (check_in < $3 AND check_out > $4)
      LIMIT 1
    `, [hotel_id, room_id, check_out, check_in]);

    // 2c. Check room blocks (separate query under a fresh snapshot)
    const blockCheckRes = await pgClient.query(`
      SELECT block_type || ': ' || coalesce(reason, '') as block_info
      FROM room_blocks 
      WHERE hotel_id = $1
        AND room_id = $2
        AND (start_time < CAST($3 || ' 23:59:59' AS TIMESTAMP) AND end_time > CAST($4 || ' 00:00:00' AS TIMESTAMP))
      LIMIT 1
    `, [hotel_id, room_id, check_out, check_in]);

    const booking_ref = bookingCheckRes.rows[0]?.booking_reference;
    const block_info = blockCheckRes.rows[0]?.block_info;

    if (booking_ref) {
      await pgClient.query('ROLLBACK');
      pgClient.release();
      pgClient = null;
      return NextResponse.json({ 
        error: `Room is already occupied under booking reference ${booking_ref} for the requested dates.` 
      }, { status: 409 });
    }
    if (block_info) {
      await pgClient.query('ROLLBACK');
      pgClient.release();
      pgClient = null;
      return NextResponse.json({ 
        error: `Room is blocked: ${block_info}` 
      }, { status: 409 });
    }

    // 3. Atomic Guest Upsert (1 database round-trip)
    let resolvedGuestId = guest_id;
    if (!resolvedGuestId) {
      if (!guest_name) {
        await pgClient.query('ROLLBACK');
        pgClient.release();
        pgClient = null;
        return NextResponse.json({ error: 'guest_name is required to create a guest record.' }, { status: 400 });
      }

      const guestUpsertQuery = `
        INSERT INTO guests (hotel_id, name, phone, email) 
        VALUES ($1, $2, $3, $4)
        ON CONFLICT (hotel_id, phone) 
        DO UPDATE SET name = EXCLUDED.name, email = COALESCE(EXCLUDED.email, guests.email)
        RETURNING id
      `;
      const guestRes = await pgClient.query(guestUpsertQuery, [
        hotel_id,
        guest_name,
        guest_phone || null,
        guest_email || null
      ]);
      resolvedGuestId = guestRes.rows[0].id;
    }

    // 4. Create Booking & Insert record
    const bookingRef = generateBookingReference();
    const payStatus = amount_paid && parseFloat(amount_paid) >= pricing.totalAmount ? 'paid' : (amount_paid && parseFloat(amount_paid) > 0 ? 'partially_paid' : 'pending');
    const bookingStatus = status || (payStatus === 'paid' ? 'confirmed' : 'pending');
    const bookingSource = source || 'staff';

    const insertBookingQuery = `
      INSERT INTO bookings (
        hotel_id, guest_id, room_id, booking_reference, check_in, check_out, 
        status, subtotal, tax_amount, discount_amount, total_amount, payment_status, source
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
      RETURNING *
    `;
    const bookingRes = await pgClient.query(insertBookingQuery, [
      hotel_id,
      resolvedGuestId,
      room_id,
      bookingRef,
      check_in,
      check_out,
      bookingStatus,
      pricing.subtotal,
      pricing.taxAmount,
      pricing.discountAmount,
      pricing.totalAmount,
      payStatus,
      bookingSource,
    ]);
    const booking = bookingRes.rows[0];

    // 5. Create Payment Record if amount paid is present
    if (amount_paid && parseFloat(amount_paid) > 0) {
      const insertPaymentQuery = `
        INSERT INTO payments (hotel_id, booking_id, amount, status, method, razorpay_payment_id)
        VALUES ($1, $2, $3, 'completed', $4, $5)
      `;
      await pgClient.query(insertPaymentQuery, [
        hotel_id,
        booking.id,
        parseFloat(amount_paid),
        payment_method || 'Cash',
        transaction_id || null,
      ]);
    }

    // Commit transaction immediately to release locks & connection back to the pool
    console.log('[BOOKING DEBUG] Committing database transaction...');
    await pgClient.query('COMMIT');
    console.log('[BOOKING DEBUG] Database transaction committed successfully. Releasing client...');
    pgClient.release();
    pgClient = null;

    // 6. Asynchronous Event Logging (Outside transaction boundaries - non-blocking)
    // Run history logging, analytics, socket relays, and webhooks in the background with individual retries
    console.log('[BOOKING DEBUG] Starting background tasks IIFE...');
    (async () => {
      const tenantDb = {
        query: (text: string, params?: any[]) => db.tenantQuery(hotel_id, text, params, staffUserId || undefined)
      } as any;

      // 0. Queue booking confirmation email if email is provided
      if (guest_email && bookingStatus === 'confirmed') {
        runWithRetry(async () => {
          const detailsQuery = `
            SELECT h.name as hotel_name, rt.name as room_type_name
            FROM hotels h
            JOIN room_types rt ON rt.hotel_id = h.id
            WHERE h.id = $1 AND rt.id = $2
            LIMIT 1
          `;
          const detailsRes = await db.tenantQuery(hotel_id, detailsQuery, [hotel_id, room_type_id]);
          const hotelName = detailsRes.rows[0]?.hotel_name || 'Hotel';
          const roomTypeName = detailsRes.rows[0]?.room_type_name || 'Room';

          const bookingSubject = `Booking Confirmed — ${hotelName}`;
          const bookingLogId = await createEmailLogEntry(hotel_id, guest_email, bookingSubject);

          await enqueueBackgroundJob(hotel_id, 'send_email', {
            emailType: 'booking_confirmation',
            recipient: guest_email,
            payload: {
              guestName: guest_name || 'Guest',
              hotelName,
              roomType: roomTypeName,
              checkIn: check_in,
              checkOut: check_out,
              confirmationCode: bookingRef,
              totalAmount: pricing.totalAmount.toString(),
              currency: 'INR',
            },
            logId: bookingLogId
          });
        }).catch((err) => {
          logger.error({ type: 'post_commit_error', error: err.message }, `[Post Commit Email Queue Failed]: ${err.message}`);
        });
      }

      // 1. Log modification history audit trail
      runWithRetry(() => logBookingHistory(
        tenantDb,
        hotel_id,
        booking.id,
        staffUserId || null,
        null,
        bookingStatus,
        {
          action: 'create',
          room_number,
          pricing,
          source: bookingSource,
          payment_status: payStatus,
        }
      )).catch((err) => {
        logger.error({ type: 'post_commit_error', error: err.message }, `[Post Commit Booking History Failed]: ${err.message}`);
      });

      // 2. Log Analytics Event
      runWithRetry(() => logAnalyticsEvent(
        tenantDb,
        hotel_id,
        'booking_created',
        'bookings',
        booking.id,
        {
          total_amount: pricing.totalAmount,
          source: bookingSource,
          room_number,
        }
      )).catch((err) => {
        logger.error({ type: 'post_commit_error', error: err.message }, `[Post Commit Analytics Failed]: ${err.message}`);
      });

      // 3. Relays realtime Socket.io notification to dashboard staff
      runWithRetry(() => relaySocketEvent(hotel_id, 'booking_created', {
        booking_id: booking.id,
        booking_reference: bookingRef,
        guest_name: guest_name || 'Guest',
        room_number,
        total_amount: pricing.totalAmount,
      })).catch((err) => {
        logger.error({ type: 'post_commit_error', error: err.message }, `[Post Commit Socket Relay Failed]: ${err.message}`);
      });

      // 4. Persistent notification for dashboard notification center
      runWithRetry(() => notifyBookingCreated(
        hotel_id,
        guest_name || 'Guest',
        booking.id,
        room_number,
        check_in
      )).catch((err) => {
        logger.error({ type: 'post_commit_error', error: err.message }, `[Post Commit Notification Failed]: ${err.message}`);
      });

      // 6. Auto-push OTA / channel-manager outbound sync so availability stays consistent
      runWithRetry(() => triggerOutboundSync(
        hotel_id,
        room_type_id,
        'availability',
        check_in,
        check_out
      )).catch((err) => {
        logger.error({ type: 'post_commit_error', error: err.message }, `[Post Commit OTA Sync Failed]: ${err.message}`);
      });

      // Helper: resolve or create a WhatsApp conversation for the guest (idempotent)
      const getOrCreateWhatsAppConversation = async (): Promise<string | null> => {
        const convQuery = `
          SELECT id FROM conversations
          WHERE hotel_id = $1 AND guest_id = $2 AND platform = 'whatsapp'
          LIMIT 1
        `;
        const convRes = await db.tenantQuery(hotel_id, convQuery, [hotel_id, resolvedGuestId]);
        if (convRes.rowCount && convRes.rowCount > 0) {
          return convRes.rows[0].id;
        }
        const createConv = await db.tenantQuery(
          hotel_id,
          "INSERT INTO conversations (hotel_id, guest_id, platform, status, responder_mode) VALUES ($1, $2, 'whatsapp', 'active', 'ai') RETURNING id",
          [hotel_id, resolvedGuestId]
        );
        return createConv.rows[0].id;
      };

      // 5. Optional WhatsApp confirmation dispatch
      if (guest_phone && (bookingSource === 'whatsapp' || bookingSource === 'website')) {
        runWithRetry(async () => {
          const conversationId = await getOrCreateWhatsAppConversation();
          if (!conversationId) return;

          console.log(`[Auto WhatsApp Confirmation] Triggering template for reference: ${bookingRef}`);
          await sendWhatsAppMessage(
            hotel_id,
            conversationId,
            guest_phone,
            {
              type: 'template',
              templateName: 'booking_confirmation',
              templateLanguage: 'en_US',
              templateComponents: [
                {
                  type: 'body',
                  parameters: [
                    { type: 'text', text: guest_name || 'Guest' },
                    { type: 'text', text: `Room ${room_number}` },
                    { type: 'text', text: `${check_in} to ${check_out}` }
                  ]
                }
              ]
            }
          );
        }).catch((err) => {
          logger.error({ type: 'post_commit_error', error: err.message }, `[Post Commit WhatsApp Failed]: ${err.message}`);
        });
      }

      // 7. Auto-create + send payment link for any outstanding balance
      const amountPaidNum = amount_paid ? parseFloat(amount_paid) : 0;
      const dueAmount = Math.max(0, pricing.totalAmount - amountPaidNum);
      if (dueAmount > 0) {
        runWithRetry(async () => {
          const conversationId = await getOrCreateWhatsAppConversation();
          const purpose: 'balance' | 'full_payment' = amountPaidNum > 0 ? 'balance' : 'full_payment';

          const link = await createPaymentLink(
            hotel_id,
            booking.id,
            resolvedGuestId as string,
            conversationId,
            dueAmount,
            purpose,
            48
          );

          if (guest_phone && conversationId) {
            await sendPaymentRequest(hotel_id, conversationId, guest_phone, dueAmount, purpose, link.paymentUrl || '');
          }

          if (guest_email) {
            const paymentLogId = await createEmailLogEntry(
              hotel_id,
              guest_email,
              `Payment Request — ${guest_name || 'Guest'}`
            );
            await enqueueBackgroundJob(hotel_id, 'send_email', {
              emailType: 'notification',
              recipient: guest_email,
              payload: {
                subject: `Payment Request — ${guest_name || 'Guest'}`,
                body: `Dear ${guest_name || 'Guest'},\n\nA ${purpose === 'balance' ? 'balance' : 'full'} payment of ₹${dueAmount.toFixed(2)} is requested for booking ${bookingRef}.\n\nPlease complete your payment here: ${link.paymentUrl}\n\nThis link expires in 48 hours. If you have any questions, please contact the front desk.`,
              },
              logId: paymentLogId,
            });
          }
        }).catch((err) => {
          logger.error({ type: 'post_commit_error', error: err.message }, `[Post Commit Payment Link Failed]: ${err.message}`);
        });
      }
    })();

    console.log('[BOOKING DEBUG] Background IIFE tasks kicked off. Returning success response...');
    return NextResponse.json({
      success: true,
      booking,
    });

  } catch (error: any) {
    if (pgClient) {
      try {
        await pgClient.query('ROLLBACK');
      } catch {}
      pgClient.release();
    }
    console.error('[POST Booking Creation Error]:', error);
    return NextResponse.json(
      { error: error.message || 'Internal Server Error' },
      { status: 500 }
    );
  }
}
