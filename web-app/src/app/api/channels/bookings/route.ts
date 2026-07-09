import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { db } from '@/lib/db/client';
import { isValidProvider } from '@/lib/channel-manager/providers';
import { getAdapter } from '@/lib/channel-manager/adapters';
import { calculatePricingDetails, generateBookingReference } from '@/lib/bookings';
import { saveMessage, updateConversationStatus } from '@/lib/db';
import { sendWhatsAppMessage, getActiveWhatsAppAccount } from '@/lib/whatsapp/api';
import { getChildLogger } from '@/lib/logger';
import { notifyBookingCreated, notifyBookingCancelled } from '@/lib/notifications';
import type { ChannelProvider, InboundBookingPayload } from '@/lib/channel-manager/types';

const logger = getChildLogger('channel-booking-ingest');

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

/**
 * POST: Ingests a validated inbound booking from an OTA adapter.
 * Creates guest, booking, conversation, sends WhatsApp confirmation, and triggers pre-arrival tasks.
 */
export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !session.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { hotel_id: hotelId } = session.user as any;
    const body = await req.json();

    const {
      provider,
      ota_booking_id,
      ota_confirmation_code,
      guest,
      check_in,
      check_out,
      room_type_id,
      room_count,
      guests_count,
      total_amount,
      commission,
      currency,
      special_requests,
      payment_status,
    } = body;

    if (!provider || !isValidProvider(provider)) {
      return NextResponse.json({ error: 'Invalid or missing provider' }, { status: 400 });
    }
    if (!ota_booking_id) {
      return NextResponse.json({ error: 'Missing ota_booking_id' }, { status: 400 });
    }
    if (!check_in || !check_out) {
      return NextResponse.json({ error: 'Missing check_in or check_out' }, { status: 400 });
    }

    const idempotencyKey = `${provider}_${ota_booking_id}`;

    return db.tenantTransaction(hotelId, async (client) => {
      // Idempotency check
      const dupCheck = await client.query(
        'SELECT id, booking_id, sync_status FROM channel_bookings WHERE idempotency_key = $1 LIMIT 1',
        [idempotencyKey]
      );
      if ((dupCheck.rowCount ?? 0) > 0) {
        const existing = dupCheck.rows[0];
        logger.info({ ota_booking_id, provider }, 'Duplicate booking ingest (idempotency match)');
        return NextResponse.json({
          success: true,
          event: 'booking_created',
          bookingId: existing.booking_id,
          message: 'Duplicate booking bypassed (idempotent)',
        }, { status: 200 });
      }

      // Map OTA room type to internal room type
      let mappedRoomTypeId = room_type_id;
      if (room_type_id) {
        const mappingRes = await client.query(
          `SELECT room_type_id FROM channel_rate_plans
           WHERE provider = $1 AND ota_room_type_id = $2 AND hotel_id = $3 LIMIT 1`,
          [provider, room_type_id, hotelId]
        );
        if ((mappingRes.rowCount ?? 0) > 0) {
          mappedRoomTypeId = mappingRes.rows[0].room_type_id;
        }
      }

      // Find or create guest
      let guestId: string;
      const guestName = guest?.name || 'OTA Guest';

      if (guest?.phone) {
        const guestRes = await client.query(
          `INSERT INTO guests (hotel_id, name, phone, email)
           VALUES ($1, $2, $3, $4)
           ON CONFLICT (hotel_id, phone) WHERE phone IS NOT NULL
           DO UPDATE SET name = EXCLUDED.name, email = COALESCE(EXCLUDED.email, guests.email)
           RETURNING id`,
          [hotelId, guestName, guest.phone, guest.email || null]
        );
        guestId = guestRes.rows[0].id;
      } else if (guest?.email) {
        const guestRes = await client.query(
          'SELECT id FROM guests WHERE hotel_id = $1 AND email = $2 LIMIT 1',
          [hotelId, guest.email]
        );
        if ((guestRes.rowCount ?? 0) > 0) {
          guestId = guestRes.rows[0].id;
        } else {
          const newGuest = await client.query(
            'INSERT INTO guests (hotel_id, name, email) VALUES ($1, $2, $3) RETURNING id',
            [hotelId, guestName, guest.email]
          );
          guestId = newGuest.rows[0].id;
        }
      } else {
        const newGuest = await client.query(
          'INSERT INTO guests (hotel_id, name) VALUES ($1, $2) RETURNING id',
          [hotelId, guestName]
        );
        guestId = newGuest.rows[0].id;
      }

      // Find a vacant room of the mapped type
      let allocatedRoomId: string | null = null;
      let allocatedRoomNumber = '';

      if (mappedRoomTypeId) {
        const roomsRes = await client.query(
          'SELECT id, room_number FROM rooms WHERE room_type_id = $1 AND hotel_id = $2 ORDER BY room_number ASC',
          [mappedRoomTypeId, hotelId]
        );

        for (const room of roomsRes.rows) {
          const overlapCheck = await client.query(
            `SELECT id FROM bookings
             WHERE hotel_id = $1 AND room_id = $2 AND status != 'cancelled'
             AND (check_in < $3 AND check_out > $4)
             LIMIT 1`,
            [hotelId, room.id, check_out, check_in]
          );
          if ((overlapCheck.rowCount ?? 0) === 0) {
            const blockCheck = await client.query(
              `SELECT id FROM room_blocks
               WHERE hotel_id = $1 AND room_id = $2
               AND (start_time < CAST($3 || ' 23:59:59' AS TIMESTAMP) AND end_time > CAST($4 || ' 00:00:00' AS TIMESTAMP))
               LIMIT 1`,
              [hotelId, room.id, check_out, check_in]
            );
            if ((blockCheck.rowCount ?? 0) === 0) {
              allocatedRoomId = room.id;
              allocatedRoomNumber = room.room_number;
              break;
            }
          }
        }
      }

      // Compute pricing
      const inDate = new Date(check_in);
      const outDate = new Date(check_out);
      const nights = Math.max(1, Math.ceil((outDate.getTime() - inDate.getTime()) / (1000 * 60 * 60 * 24)));
      const ratePerNight = total_amount ? total_amount / nights : 0;
      const pricing = calculatePricingDetails(ratePerNight, check_in, check_out, 0);

      const bookingRef = generateBookingReference();
      let bookingId: string | null = null;

      if (allocatedRoomId) {
        // Create internal booking
        const bkRes = await client.query(
          `INSERT INTO bookings (
            hotel_id, guest_id, room_id, booking_reference, check_in, check_out,
            status, subtotal, tax_amount, discount_amount, total_amount, payment_status, source, special_requests
          )
          VALUES ($1, $2, $3, $4, $5, $6, 'confirmed', $7, $8, $9, $10, $11, 'ota', $12)
          RETURNING id, booking_reference`,
          [
            hotelId,
            guestId,
            allocatedRoomId,
            bookingRef,
            check_in,
            check_out,
            pricing.subtotal,
            pricing.taxAmount,
            pricing.discountAmount,
            pricing.totalAmount,
            payment_status || 'pending',
            special_requests || null,
          ]
        );
        bookingId = bkRes.rows[0].id;
      }

      // Insert channel booking mapping
      const cbRes = await client.query(
        `INSERT INTO channel_bookings (
          hotel_id, booking_id, provider, ota_booking_id, ota_confirmation_code, ota_guest_name,
          ota_guest_email, ota_guest_phone, ota_payload, sync_status, idempotency_key,
          ota_total_amount, ota_commission, ota_currency, ota_check_in, ota_check_out
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)
        RETURNING id`,
        [
          hotelId,
          bookingId,
          provider,
          ota_booking_id,
          ota_confirmation_code || null,
          guestName,
          guest?.email || null,
          guest?.phone || null,
          JSON.stringify(body),
          bookingId ? 'confirmed' : 'conflict',
          idempotencyKey,
          total_amount || 0,
          commission || null,
          currency || 'INR',
          check_in,
          check_out,
        ]
      );
      const channelBookingId = cbRes.rows[0].id;

      // Log event
      await client.query(
        `INSERT INTO channel_logs (hotel_id, provider, event_type, severity, message, channel_booking_id)
         VALUES ($1, $2, 'booking_created', 'info', $3, $4)`,
        [
          hotelId,
          provider,
          `Booking ingest: ${guestName} (Ref: ${bookingRef}, Room: ${allocatedRoomNumber || 'unassigned'})`,
          channelBookingId,
        ]
      );

      if (bookingId) {
        // Notify
        await notifyBookingCreated(hotelId, guestName, bookingId, 'OTA Room', check_in);

        // Create conversation for WhatsApp follow-up
        if (guest?.phone) {
          const formattedPhone = guest.phone.replace(/\D/g, '');
          if (formattedPhone) {
            let conversationId: string;
            const convRes = await client.query(
              'SELECT id FROM conversations WHERE hotel_id = $1 AND guest_id = $2 AND platform = \'whatsapp\' LIMIT 1',
              [hotelId, guestId]
            );
            if (convRes.rows && convRes.rows.length > 0) {
              conversationId = convRes.rows[0].id;
            } else {
              const newConv = await client.query(
                `INSERT INTO conversations (hotel_id, guest_id, platform, status, responder_mode, title)
                 VALUES ($1, $2, 'whatsapp', 'active', 'ai_handling', $3)
                 RETURNING id`,
                [hotelId, guestId, `WhatsApp chat with ${guestName}`]
              );
              conversationId = newConv.rows[0].id;
            }

            // Send WhatsApp booking confirmation (non-blocking)
            const account = await getActiveWhatsAppAccount(hotelId);
            if (account) {
              const providerName = provider === 'booking_com' ? 'Booking.com' : provider === 'agoda' ? 'Agoda' : provider === 'expedia' ? 'Expedia Group' : 'OTA';
              const msgText = `Hello ${guestName}! Thank you for choosing us via ${providerName}. Your reservation is confirmed (Ref: ${bookingRef}) for check-in on ${check_in}. I am Radha, your AI Concierge. Let me know if you need any assistance before or during your stay!`;

              sendWhatsAppMessage(hotelId, conversationId, formattedPhone, {
                type: 'text',
                text: msgText,
              }).then((res) => {
                if (res.success) {
                  saveMessage(conversationId, 'ai', 'Radha AI', msgText, null, {}, 'sent', null, `welcome_${bookingRef}`, hotelId).catch(() => {});
                }
              }).catch((err) => {
                logger.error({ err, guestId }, 'Failed to send WhatsApp booking confirmation');
              });
            }

            // Trigger pre-arrival tasks (non-blocking)
            import('@/trigger/preArrival').then(({ createPreArrivalTasks }) => {
              createPreArrivalTasks.trigger({
                hotelId,
                guestId,
                guestName,
                guestPhone: formattedPhone,
                bookingRef,
                checkIn: check_in,
                conversationId,
              }).catch((err: any) => {
                logger.error({ err }, 'Failed to trigger pre-arrival tasks');
              });
            }).catch(() => {});
          }
        }
      }

      return NextResponse.json({
        success: true,
        event: bookingId ? 'booking_created' : 'booking_conflict',
        bookingId,
        channelBookingId,
        bookingReference: bookingRef,
        roomNumber: allocatedRoomNumber || null,
        message: bookingId ? `Booking confirmed (Ref: ${bookingRef})` : 'Booking registered but no room was available',
      });
    });
  } catch (error: any) {
    logger.error({ error: error.message }, 'OTA booking ingest POST error');
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}
