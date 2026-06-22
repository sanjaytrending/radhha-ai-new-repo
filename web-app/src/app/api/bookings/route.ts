import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '../auth/[...nextauth]/route';
import { z } from 'zod';
import { db, runWithRetry } from '@/lib/db/client';
import { logger } from '@/lib/logger';
import { 
  generateBookingReference, 
  calculateBookingPrice, 
  checkRoomAvailability, 
  logBookingHistory, 
  logAnalyticsEvent 
} from '@/lib/bookings';
import { relaySocketEvent } from '@/lib/socket/relay';
import { sendWhatsAppMessage } from '@/lib/whatsapp/api';
import { notifyBookingCreated, notifyBookingCancelled } from '@/lib/notifications';

// Booking creation validation schema (inline — allows guest_id to be optional)
const createBookingSchema = z.object({
  room_id: z.string().uuid({ message: 'room_id must be a valid UUID.' }),
  check_in: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, { message: 'check_in must be YYYY-MM-DD.' }),
  check_out: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, { message: 'check_out must be YYYY-MM-DD.' }),
  discount_amount: z.number().nonnegative({ message: 'discount_amount cannot be negative.' }).optional(),
  source: z.enum(['website', 'whatsapp', 'staff', 'walk_in', 'phone_call', 'ota']).optional(),
  guest_id: z.string().uuid().optional(),
  guest_name: z.string().max(255).optional(),
  guest_phone: z.string().max(30).optional(),
  guest_email: z.string().email().max(255).optional(),
});


export async function GET(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !session.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { hotel_id: hotelId } = session.user as any;

    const query = `
      SELECT b.id, b.hotel_id, b.guest_id, b.room_id, b.booking_reference, b.check_in, b.check_out, 
             b.status, b.subtotal, b.tax_amount, b.discount_amount, b.total_amount, b.payment_status, 
             b.source, b.created_at, g.name as guest_name, g.phone as guest_phone, r.room_number
      FROM bookings b
      JOIN guests g ON b.guest_id = g.id
      JOIN rooms r ON b.room_id = r.id
      WHERE b.hotel_id = $1
      ORDER BY b.created_at DESC
    `;
    const result = await db.query(query, [hotelId]);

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
  let pgClient: any = null;
  try {
    // --- Authentication: require valid session ---
    const session = await getServerSession(authOptions);
    if (!session || !session.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id: staffUserId, hotel_id: sessionHotelId } = session.user as any;
    const body = await req.json();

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
    const roomRes = await db.query(roomMetadataQuery, [room_id, hotel_id]);
    if (roomRes.rowCount === 0) {
      return NextResponse.json({ error: 'Room not found.' }, { status: 404 });
    }
    const { room_type_id, room_number, base_price } = roomRes.rows[0];

    // Compute pricing details
    const basePriceVal = parseFloat(base_price);
    const inDate = new Date(check_in);
    const outDate = new Date(check_out);
    const diffMs = outDate.getTime() - inDate.getTime();
    const nights = Math.ceil(diffMs / (1000 * 60 * 60 * 24));
    if (nights <= 0) {
      return NextResponse.json({ error: 'Check-out date must be after check-in date.' }, { status: 400 });
    }
    const subtotal = basePriceVal * nights;
    const taxAmount = Math.round(subtotal * 0.18 * 100) / 100;
    const totalAmount = Math.max(0, subtotal + taxAmount - (discount_amount ?? 0));
    const pricing = {
      subtotal: Math.round(subtotal * 100) / 100,
      taxAmount,
      discountAmount: discount_amount ?? 0,
      totalAmount: Math.round(totalAmount * 100) / 100,
      nights,
    };

    pgClient = await db.getClient();
    // Start database transaction
    await pgClient.query('BEGIN');

    // Enable Row-Level Security tenant parameter
    await pgClient.query("SELECT set_config('app.current_hotel_id', $1, true)", [hotel_id]);

    // 2. Optimized unified Availability & Blocks lock query (1 database round-trip)
    const availabilityQuery = `
      SELECT 
        r.id,
        (
          SELECT booking_reference 
          FROM bookings 
          WHERE hotel_id = $1 
            AND room_id = $2 
            AND status != 'cancelled'
            AND (check_in < $3 AND check_out > $4)
          LIMIT 1
        ) as booking_ref,
        (
          SELECT block_type || ': ' || coalesce(reason, '') 
          FROM room_blocks 
          WHERE hotel_id = $1
            AND room_id = $2
            AND (start_time < CAST($3 || ' 23:59:59' AS TIMESTAMP) AND end_time > CAST($4 || ' 00:00:00' AS TIMESTAMP))
          LIMIT 1
        ) as block_info
      FROM rooms r
      WHERE r.id = $2 AND r.hotel_id = $1
      FOR UPDATE
    `;
    const availRes = await pgClient.query(availabilityQuery, [hotel_id, room_id, check_out, check_in]);
    if (availRes.rowCount === 0) {
      await pgClient.query('ROLLBACK');
      pgClient.release();
      pgClient = null;
      return NextResponse.json({ error: 'Room not found.' }, { status: 404 });
    }

    const { booking_ref, block_info } = availRes.rows[0];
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
    const payStatus = amount_paid && parseFloat(amount_paid) >= pricing.totalAmount ? 'paid' : (amount_paid && parseFloat(amount_paid) > 0 ? 'partially_refunded' : 'pending');
    const bookingStatus = payStatus === 'paid' ? 'confirmed' : 'pending';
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
        INSERT INTO payments (hotel_id, booking_id, amount, status, payment_method, transaction_id)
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
    await pgClient.query('COMMIT');
    pgClient.release();
    pgClient = null;

    // 6. Asynchronous Event Logging (Outside transaction boundaries - non-blocking)
    // Run history logging, analytics, socket relays, and webhooks in the background with individual retries
    (async () => {
      // 1. Log modification history audit trail
      runWithRetry(() => logBookingHistory(
        db as any,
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
        db as any,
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

      // 5. Optional WhatsApp confirmation dispatch
      if (guest_phone && (bookingSource === 'whatsapp' || bookingSource === 'website')) {
        runWithRetry(async () => {
          const convQuery = `
            SELECT id FROM conversations 
            WHERE hotel_id = $1 AND guest_id = $2 AND platform = 'whatsapp' 
            LIMIT 1
          `;
          const convRes = await db.query(convQuery, [hotel_id, resolvedGuestId]);
          
          let conversationId;
          if (convRes.rowCount && convRes.rowCount > 0) {
            conversationId = convRes.rows[0].id;
          } else {
            const createConv = await db.query(
              "INSERT INTO conversations (hotel_id, guest_id, platform, status, responder_mode) VALUES ($1, $2, 'whatsapp', 'active', 'ai') RETURNING id",
              [hotel_id, resolvedGuestId]
            );
            conversationId = createConv.rows[0].id;
          }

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
    })();

    return NextResponse.json({
      success: true,
      booking,
    });

  } catch (error: any) {
    if (pgClient) {
      try {
        await pgClient.query('ROLLBACK');
      } catch (rollErr) {}
      pgClient.release();
    }
    console.error('[POST Booking Creation Error]:', error);
    return NextResponse.json(
      { error: error.message || 'Internal Server Error' },
      { status: 500 }
    );
  }
}
