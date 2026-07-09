/**
 * Radha AI — Channel Manager Core Engine
 * Processes inbound OTA booking webhooks, manages guest creation, allocates rooms, and logs history.
 */

import { db } from '../../db/client';
import { getAdapter } from '../adapters';
import { normalizeHeaders } from '../utils';
import { checkRoomAvailability, calculatePricingDetails, generateBookingReference } from '../../bookings';
import { triggerOutboundSync } from '../sync';
import { saveMessage } from '../../db';
import { sendWhatsAppMessage, getActiveWhatsAppAccount } from '../../whatsapp/api';
import { relaySocketEvent } from '../../socket/relay';
import { notifyBookingCreated, notifyBookingCancelled } from '../../notifications';
import type { 
  ChannelProvider, 
  InboundBookingPayload, 
  InboundCancellationPayload, 
  InboundModificationPayload 
} from '../types';
import { getChildLogger } from '../../logger';

const logger = getChildLogger('channel-engine');

/**
 * Main entry point for inbound webhook processing.
 * Runs signature validation, resolves connection details, and processes the payload.
 */
export async function processInboundWebhook(
  provider: ChannelProvider,
  rawHeaders: Record<string, string | string[] | undefined>,
  rawBody: string
): Promise<{ success: boolean; event: string; bookingId?: string; reason?: string }> {
  
  const headers = normalizeHeaders(rawHeaders);
  let body: Record<string, any>;
  try {
    body = JSON.parse(rawBody);
  } catch (err) {
    throw new Error('Invalid JSON payload');
  }

  // 1. Resolve property identifier from payload to fetch connection
  let propertyId = body.property_id || body.hotel_id || body.hotel_code || body.site_id || body.listing_id || body.propertyId || body.hotelId || body.hotelCode;
  
  if (!propertyId && body.reservation) {
    const r = body.reservation;
    propertyId = r.property_id || r.hotel_id || r.hotel_code || r.site_id || r.listing_id;
  }
  if (!propertyId && body.booking) {
    const b = body.booking;
    propertyId = b.property_id || b.hotel_id || b.hotel_code || b.site_id || b.listing_id;
  }

  let connection: any = null;

  if (propertyId) {
    // Lookup connection by provider and property ID (using SECURITY DEFINER bypass helper)
    const connRes = await db.query(
      'SELECT * FROM lookup_channel_connection($1, $2) LIMIT 1',
      [provider, String(propertyId)]
    );
    if (connRes.rows && connRes.rows.length > 0) {
      connection = connRes.rows[0];
    }
  }

  // 2. If property ID is missing or connection not found, try to resolve via booking ID
  const adapter = getAdapter(provider);
  const eventType = adapter.getWebhookEventType(body);

  if (!connection) {
    let otaBookingId = body.ota_booking_id || body.booking_id || body.reservation_id || body.id;
    if (!otaBookingId && (eventType === 'cancellation' || eventType === 'modification')) {
      try {
        const parsed = eventType === 'cancellation' 
          ? adapter.parseCancellationWebhook(body) 
          : adapter.parseModificationWebhook(body);
        otaBookingId = parsed.ota_booking_id;
      } catch (err) {
        // Suppress parsing errors during resolution phase
      }
    }

    if (otaBookingId) {
      const bookingRes = await db.query(
        'SELECT hotel_id FROM lookup_channel_booking($1, $2) LIMIT 1',
        [provider, String(otaBookingId)]
      );
      if (bookingRes.rows && bookingRes.rows.length > 0) {
        const hotelId = bookingRes.rows[0].hotel_id;
        const connRes = await db.query(
          'SELECT * FROM channel_connections WHERE hotel_id = $1 AND provider = $2 LIMIT 1',
          [hotelId, provider]
        );
        if (connRes.rows && connRes.rows.length > 0) {
          connection = connRes.rows[0];
        }
      }
    }
  }

  if (!connection) {
    logger.warn({ provider, propertyId }, 'No connection found for incoming webhook.');
    return { success: false, event: 'unknown', reason: 'Channel connection not found or inactive' };
  }

  const hotelId = connection.hotel_id;

  // 3. Webhook Signature Validation
  if (connection.webhook_secret) {
    const signature = headers['x-booking-signature'] || headers['x-signature'] || headers['authorization'] || headers['x-hmac-signature'] || headers['x-webhook-signature'];
    
    if (!signature) {
      // Log rejected webhook
      await db.tenantQuery(
        hotelId,
        `INSERT INTO channel_logs (hotel_id, provider, event_type, severity, message, request_data)
         VALUES ($1, $2, 'webhook_rejected', 'warn', 'Webhook signature header missing', $3)`,
        [hotelId, provider, JSON.stringify({ headers, body })]
      );
      throw new Error('Webhook signature header missing');
    }

    const isValid = adapter.verifyWebhook(headers, rawBody, connection.webhook_secret);
    if (!isValid) {
      await db.tenantQuery(
        hotelId,
        `INSERT INTO channel_logs (hotel_id, provider, event_type, severity, message, request_data)
         VALUES ($1, $2, 'webhook_rejected', 'critical', 'Webhook signature verification failed', $3)`,
        [hotelId, provider, JSON.stringify({ headers, body })]
      );
      throw new Error('Webhook signature verification failed');
    }
  }

  // Log webhook verified event
  await db.tenantQuery(
    hotelId,
    `INSERT INTO channel_logs (hotel_id, provider, event_type, severity, message, request_data)
     VALUES ($1, $2, 'webhook_verified', 'info', 'Webhook verified successfully', $3)`,
    [hotelId, provider, JSON.stringify({ eventType, propertyId })]
  );

  // 4. Delegate to tenant-isolated transaction processing
  return db.tenantTransaction(hotelId, async (client) => {
    switch (eventType) {
      case 'booking': {
        const payload = adapter.parseBookingWebhook(body);
        return handleInboundBooking(client, hotelId, provider, payload);
      }
      case 'cancellation': {
        const payload = adapter.parseCancellationWebhook(body);
        return handleInboundCancellation(client, hotelId, provider, payload);
      }
      case 'modification': {
        const payload = adapter.parseModificationWebhook(body);
        return handleInboundModification(client, hotelId, provider, payload);
      }
      default:
        logger.warn({ provider, eventType }, 'Unsupported or unknown webhook event type');
        return { success: false, event: 'unknown', reason: `Unsupported event type: ${eventType}` };
    }
  });
}

/**
 * Handle new bookings. Maps room type, assigns a vacant room, creates the guest, and triggers sync.
 */
async function handleInboundBooking(
  client: any,
  hotelId: string,
  provider: ChannelProvider,
  payload: InboundBookingPayload
): Promise<{ success: boolean; event: string; bookingId?: string; reason?: string }> {

  const idempotencyKey = `${provider}_${payload.ota_booking_id}`;

  // Idempotency check: see if booking is already registered
  const duplicateCheck = await client.query(
    'SELECT id, booking_id, sync_status FROM channel_bookings WHERE idempotency_key = $1 LIMIT 1',
    [idempotencyKey]
  );

  if (duplicateCheck.rowCount > 0) {
    const existing = duplicateCheck.rows[0];
    logger.info({ otaBookingId: payload.ota_booking_id, provider }, 'Duplicate webhook booking received (idempotency match)');
    return { 
      success: true, 
      event: 'booking_created', 
      bookingId: existing.booking_id,
      reason: 'Duplicate booking bypassed (idempotent)' 
    };
  }

  // Map OTA room type to internal room type
  const mappingRes = await client.query(
    `SELECT room_type_id FROM channel_rate_plans 
     WHERE provider = $1 AND ota_room_type_id = $2 AND hotel_id = $3 LIMIT 1`,
    [provider, payload.room_type_id, hotelId]
  );

  if (mappingRes.rowCount === 0) {
    logger.warn({ provider, otaRoomType: payload.room_type_id }, 'No room type mapping found for OTA room type');
    return { success: false, event: 'booking_created', reason: `Missing room type mapping for OTA room type: ${payload.room_type_id}` };
  }

  const roomTypeId = mappingRes.rows[0].room_type_id;

  // Query rooms of this room type
  const roomsRes = await client.query(
    'SELECT id, room_number FROM rooms WHERE room_type_id = $1 AND hotel_id = $2 ORDER BY room_number ASC',
    [roomTypeId, hotelId]
  );

  let allocatedRoomId: string | null = null;
  let allocatedRoomNumber: string = '';

  // Pessimistic allocation check for each room
  for (const room of roomsRes.rows) {
    const availability = await checkRoomAvailability(client, hotelId, room.id, payload.check_in, payload.check_out);
    if (availability.vacant) {
      allocatedRoomId = room.id;
      allocatedRoomNumber = room.room_number;
      break;
    }
  }

  // Handle overbooking conflict
  if (!allocatedRoomId) {
    logger.error({ otaBookingId: payload.ota_booking_id, provider }, 'Overbooking Alert: No vacant room available for OTA booking dates');

    // Register mapping as conflict
    const conflictRes = await client.query(
      `INSERT INTO channel_bookings (
        hotel_id, provider, ota_booking_id, ota_confirmation_code, ota_guest_name,
        ota_guest_email, ota_guest_phone, ota_payload, sync_status, idempotency_key,
        ota_total_amount, ota_currency, ota_check_in, ota_check_out
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'conflict', $9, $10, $11, $12, $13)
      RETURNING id`,
      [
        hotelId,
        provider,
        payload.ota_booking_id,
        payload.ota_confirmation_code || null,
        payload.guest.name,
        payload.guest.email || null,
        payload.guest.phone || null,
        JSON.stringify(payload.raw_payload),
        idempotencyKey,
        payload.total_amount,
        payload.currency,
        payload.check_in,
        payload.check_out
      ]
    );

    const channelBookingId = conflictRes.rows[0].id;

    // Log to channel logs
    await client.query(
      `INSERT INTO channel_logs (hotel_id, provider, event_type, severity, message, channel_booking_id, request_data)
       VALUES ($1, $2, 'error', 'critical', $3, $4, $5)`,
      [
        hotelId,
        provider,
        `Overbooking Conflict: No vacant rooms available for booking ${payload.ota_booking_id}`,
        channelBookingId,
        JSON.stringify(payload)
      ]
    );

    // Relay socket alert
    await relaySocketEvent(hotelId, 'security_alert', {
      type: 'overbooking',
      message: `Overbooking Conflict on ${provider} for booking ${payload.ota_booking_id}`,
      ota_booking_id: payload.ota_booking_id
    });

    return { success: false, event: 'booking_created', reason: 'Overbooking conflict' };
  }

  // Guest Upsert
  let guestId: string;
  const guestUpsertQuery = `
    INSERT INTO guests (hotel_id, name, phone, email) 
    VALUES ($1, $2, $3, $4)
    ON CONFLICT (hotel_id, phone) WHERE phone IS NOT NULL
    DO UPDATE SET name = EXCLUDED.name, email = COALESCE(EXCLUDED.email, guests.email)
    RETURNING id
  `;
  const guestRes = await client.query(guestUpsertQuery, [
    hotelId,
    payload.guest.name,
    payload.guest.phone || null,
    payload.guest.email || null
  ]);
  guestId = guestRes.rows[0].id;

  // Create internal booking
  const pricing = calculatePricingDetails(payload.total_amount / Math.max(1, (new Date(payload.check_out).getTime() - new Date(payload.check_in).getTime()) / (1000 * 60 * 60 * 24)), payload.check_in, payload.check_out, 0);
  const bookingRef = generateBookingReference();

  const insertBookingQuery = `
    INSERT INTO bookings (
      hotel_id, guest_id, room_id, booking_reference, check_in, check_out, 
      status, subtotal, tax_amount, discount_amount, total_amount, payment_status, source
    )
    VALUES ($1, $2, $3, $4, $5, $6, 'confirmed', $7, $8, $9, $10, 'pending', 'ota')
    RETURNING id, booking_reference
  `;
  const bookingRes = await client.query(insertBookingQuery, [
    hotelId,
    guestId,
    allocatedRoomId,
    bookingRef,
    payload.check_in,
    payload.check_out,
    pricing.subtotal,
    pricing.taxAmount,
    pricing.discountAmount,
    pricing.totalAmount
  ]);
  const bookingId = bookingRes.rows[0].id;

  // Insert channel booking mapping
  const mappingInsertQuery = `
    INSERT INTO channel_bookings (
      hotel_id, booking_id, provider, ota_booking_id, ota_confirmation_code, ota_guest_name,
      ota_guest_email, ota_guest_phone, ota_payload, sync_status, idempotency_key,
      ota_total_amount, ota_commission, ota_currency, ota_check_in, ota_check_out
    )
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'confirmed', $10, $11, $12, $13, $14, $15)
    RETURNING id
  `;
  const chanBkRes = await client.query(mappingInsertQuery, [
    hotelId,
    bookingId,
    provider,
    payload.ota_booking_id,
    payload.ota_confirmation_code || null,
    payload.guest.name,
    payload.guest.email || null,
    payload.guest.phone || null,
    JSON.stringify(payload.raw_payload),
    idempotencyKey,
    payload.total_amount,
    payload.commission || null,
    payload.currency,
    payload.check_in,
    payload.check_out
  ]);
  const channelBookingId = chanBkRes.rows[0].id;

  // Audit Log
  await client.query(
    `INSERT INTO channel_logs (hotel_id, provider, event_type, severity, message, channel_booking_id)
     VALUES ($1, $2, 'booking_created', 'info', $3, $4)`,
    [
      hotelId,
      provider,
      `Inbound booking created for ${payload.guest.name} (Ref: ${bookingRef}, Room: ${allocatedRoomNumber})`,
      channelBookingId
    ]
  );

  // DB-Backed Notifications
  const rtRes = await client.query('SELECT name FROM room_types WHERE id = $1 LIMIT 1', [roomTypeId]);
  const roomTypeName = rtRes.rows[0]?.name || 'Standard Room';
  await notifyBookingCreated(hotelId, payload.guest.name, bookingId, roomTypeName, payload.check_in);

  // Relay real-time socket events
  await relaySocketEvent(hotelId, 'booking_created', {
    id: bookingId,
    booking_reference: bookingRef,
    room_number: allocatedRoomNumber,
    guest_name: payload.guest.name,
    check_in: payload.check_in,
    check_out: payload.check_out,
    total_amount: payload.total_amount,
    source: 'ota'
  });

  // Outbound Sync: push updated availability
  triggerOutboundSync(hotelId, roomTypeId, 'availability').catch((err) => {
    logger.error({ err, roomTypeId }, 'Failed to run outbound sync on booking creation');
  });

  // WhatsApp welcome & CRM Automation Hook (Phase 3B Guest Journey)
  if (payload.guest.phone) {
    const formattedPhone = payload.guest.phone.replace(/\D/g, '');
    if (formattedPhone) {
      sendWhatsAppWelcomeMessage(hotelId, guestId, payload.guest.name, formattedPhone, bookingRef, payload.check_in, provider).catch((err) => {
        logger.error({ err, guestId }, 'Failed WhatsApp guest journey automation welcome');
      });
    }
  }

  return { success: true, event: 'booking_created', bookingId };
}

/**
 * Handle cancellations. Updates internal reservation to cancelled, logs history, and triggers sync.
 */
async function handleInboundCancellation(
  client: any,
  hotelId: string,
  provider: ChannelProvider,
  payload: InboundCancellationPayload
): Promise<{ success: boolean; event: string; reason?: string }> {

  // Resolve mapping
  const mappingRes = await client.query(
    'SELECT id, booking_id, ota_guest_name FROM channel_bookings WHERE provider = $1 AND ota_booking_id = $2 LIMIT 1',
    [provider, payload.ota_booking_id]
  );

  if (mappingRes.rowCount === 0) {
    logger.warn({ provider, otaBookingId: payload.ota_booking_id }, 'Cancellation webhook received for unregistered booking');
    return { success: false, event: 'booking_cancelled', reason: 'Unregistered booking ID' };
  }

  const mapping = mappingRes.rows[0];
  
  if (mapping.booking_id) {
    // 1. Cancel internal booking
    await client.query(
      "UPDATE bookings SET status = 'cancelled', updated_at = CURRENT_TIMESTAMP WHERE id = $1 AND hotel_id = $2",
      [mapping.booking_id, hotelId]
    );

    // 2. Fetch room type for sync update
    const roomTypeRes = await client.query(
      'SELECT r.room_type_id FROM bookings b JOIN rooms r ON b.room_id = r.id WHERE b.id = $1 LIMIT 1',
      [mapping.booking_id]
    );
    const roomTypeId = roomTypeRes.rows[0]?.room_type_id;

    // 3. Update mapping status
    await client.query(
      "UPDATE channel_bookings SET sync_status = 'cancelled', updated_at = CURRENT_TIMESTAMP WHERE id = $1",
      [mapping.id]
    );

    // 4. Log audit event
    await client.query(
      `INSERT INTO channel_logs (hotel_id, provider, event_type, severity, message, channel_booking_id)
       VALUES ($1, $2, 'booking_cancelled', 'info', $3, $4)`,
      [
        hotelId,
        provider,
        `Inbound cancellation processed for ${mapping.ota_guest_name} (OTA ID: ${payload.ota_booking_id})`,
        mapping.id
      ]
    );

    // 5. Send notification
    await notifyBookingCancelled(hotelId, mapping.ota_guest_name, mapping.booking_id);

    // 6. Relay socket event
    await relaySocketEvent(hotelId, 'booking_updated', {
      id: mapping.booking_id,
      status: 'cancelled',
      source: 'ota'
    });

    // 7. Trigger outbound sync
    if (roomTypeId) {
      triggerOutboundSync(hotelId, roomTypeId, 'availability').catch((err) => {
        logger.error({ err, roomTypeId }, 'Failed to run outbound sync on cancellation');
      });
    }
  }

  return { success: true, event: 'booking_cancelled' };
}

/**
 * Handle modifications. Re-locks rooms, shifts dates, updates pricing/allotments, or records conflicts.
 */
async function handleInboundModification(
  client: any,
  hotelId: string,
  provider: ChannelProvider,
  payload: InboundModificationPayload
): Promise<{ success: boolean; event: string; reason?: string }> {

  const mappingRes = await client.query(
    'SELECT id, booking_id, ota_guest_name FROM channel_bookings WHERE provider = $1 AND ota_booking_id = $2 LIMIT 1',
    [provider, payload.ota_booking_id]
  );

  if (mappingRes.rowCount === 0) {
    logger.warn({ provider, otaBookingId: payload.ota_booking_id }, 'Modification webhook received for unregistered booking');
    return { success: false, event: 'booking_modified', reason: 'Unregistered booking ID' };
  }

  const mapping = mappingRes.rows[0];
  const bookingId = mapping.booking_id;

  if (!bookingId) {
    return { success: false, event: 'booking_modified', reason: 'No internal booking mapped to this reservation' };
  }

  // Fetch current booking data
  const bkRes = await client.query(
    'SELECT room_id, check_in, check_out FROM bookings WHERE id = $1 AND hotel_id = $2 LIMIT 1',
    [bookingId, hotelId]
  );
  if (bkRes.rowCount === 0) return { success: false, event: 'booking_modified', reason: 'Mapped internal booking not found' };

  const current = bkRes.rows[0];
  const newCheckIn = payload.changes.check_in || current.check_in;
  const newCheckOut = payload.changes.check_out || current.check_out;

  let roomTypeId = payload.changes.room_type_id;
  if (roomTypeId) {
    // Map room type ID
    const mappingRes = await client.query(
      `SELECT room_type_id FROM channel_rate_plans 
       WHERE provider = $1 AND ota_room_type_id = $2 AND hotel_id = $3 LIMIT 1`,
      [provider, roomTypeId, hotelId]
    );
    roomTypeId = mappingRes.rows[0]?.room_type_id || null;
  }

  // If room type or dates changed, we must re-evaluate vacancy
  const datesChanged = newCheckIn !== current.check_in || newCheckOut !== current.check_out;
  const roomTypeRes = await client.query(
    'SELECT r.room_type_id, r.room_number FROM rooms r WHERE r.id = $1 LIMIT 1',
    [current.room_id]
  );
  const currentRoomTypeId = roomTypeRes.rows[0]?.room_type_id;

  const typeChanged = roomTypeId && roomTypeId !== currentRoomTypeId;

  if (datesChanged || typeChanged) {
    // Determine target room type
    const targetRoomTypeId = roomTypeId || currentRoomTypeId;

    // Search rooms of this room type for vacancy
    const roomsRes = await client.query(
      'SELECT id, room_number FROM rooms WHERE room_type_id = $1 AND hotel_id = $2 ORDER BY room_number ASC',
      [targetRoomTypeId, hotelId]
    );

    let allocatedRoomId: string | null = null;
    let allocatedRoomNumber: string = '';

    for (const room of roomsRes.rows) {
      // Temporarily ignore the current booking itself during vacancy checks on the same room
      if (room.id === current.room_id && targetRoomTypeId === currentRoomTypeId) {
        // If dates overlap, check if vacancy check is clean excluding current booking
        const overlappingQuery = `
          SELECT id FROM bookings
          WHERE hotel_id = $1 
            AND room_id = $2 
            AND id != $3
            AND status != 'cancelled'
            AND (check_in < $4 AND check_out > $5)
        `;
        const overlap = await client.query(overlappingQuery, [hotelId, room.id, bookingId, newCheckOut, newCheckIn]);
        if (overlap.rowCount === 0) {
          allocatedRoomId = room.id;
          allocatedRoomNumber = room.room_number;
          break;
        }
      } else {
        const availability = await checkRoomAvailability(client, hotelId, room.id, newCheckIn, newCheckOut);
        if (availability.vacant) {
          allocatedRoomId = room.id;
          allocatedRoomNumber = room.room_number;
          break;
        }
      }
    }

    if (!allocatedRoomId) {
      // Modification conflict (cannot accommodate)
      await client.query(
        "UPDATE channel_bookings SET sync_status = 'conflict', ota_payload = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2",
        [JSON.stringify(payload.raw_payload), mapping.id]
      );

      await client.query(
        `INSERT INTO channel_logs (hotel_id, provider, event_type, severity, message, channel_booking_id)
         VALUES ($1, $2, 'error', 'critical', $3, $4)`,
        [
          hotelId,
          provider,
          `Modification Conflict: Cannot accommodate shift to dates ${newCheckIn} to ${newCheckOut} (OTA ID: ${payload.ota_booking_id})`,
          mapping.id
        ]
      );

      // Alert dashboard
      await relaySocketEvent(hotelId, 'security_alert', {
        type: 'modification_conflict',
        message: `Modification Conflict on ${provider} for booking ${payload.ota_booking_id}`,
        ota_booking_id: payload.ota_booking_id
      });

      return { success: false, event: 'booking_modified', reason: 'Cannot accommodate modified dates' };
    }

    // Update internal booking
    const pricingRes = await client.query('SELECT base_price FROM room_types WHERE id = $1 LIMIT 1', [targetRoomTypeId]);
    const basePrice = parseFloat(pricingRes.rows[0]?.base_price || '0');
    const pricing = calculatePricingDetails(basePrice, newCheckIn, newCheckOut, 0);

    await client.query(
      `UPDATE bookings 
       SET check_in = $1, check_out = $2, room_id = $3, subtotal = $4, tax_amount = $5, total_amount = $6, updated_at = CURRENT_TIMESTAMP
       WHERE id = $7`,
      [newCheckIn, newCheckOut, allocatedRoomId, pricing.subtotal, pricing.taxAmount, pricing.totalAmount, bookingId]
    );

    // Update mapping record
    await client.query(
      `UPDATE channel_bookings 
       SET sync_status = 'modified', ota_payload = $1, ota_check_in = $2, ota_check_out = $3, ota_total_amount = COALESCE($4, ota_total_amount), updated_at = CURRENT_TIMESTAMP 
       WHERE id = $5`,
      [JSON.stringify(payload.raw_payload), newCheckIn, newCheckOut, payload.changes.total_amount || null, mapping.id]
    );

    // Log update
    await client.query(
      `INSERT INTO channel_logs (hotel_id, provider, event_type, severity, message, channel_booking_id)
       VALUES ($1, $2, 'booking_modified', 'info', $3, $4)`,
      [
        hotelId,
        provider,
        `Inbound modification processed for ${mapping.ota_guest_name} (OTA ID: ${payload.ota_booking_id}). Dates shifted to ${newCheckIn} to ${newCheckOut}, Room: ${allocatedRoomNumber}`,
        mapping.id
      ]
    );

    // Relay socket event
    await relaySocketEvent(hotelId, 'booking_updated', {
      id: bookingId,
      check_in: newCheckIn,
      check_out: newCheckOut,
      room_number: allocatedRoomNumber,
      total_amount: pricing.totalAmount,
      status: 'confirmed',
      source: 'ota'
    });

    // Trigger sync updates (both old and new room types if different)
    triggerOutboundSync(hotelId, currentRoomTypeId, 'availability').catch(() => {});
    if (typeChanged && targetRoomTypeId) {
      triggerOutboundSync(hotelId, targetRoomTypeId, 'availability').catch(() => {});
    }
  } else {
    // No date/room type change. Just update payload and meta
    await client.query(
      `UPDATE channel_bookings 
       SET ota_payload = $1, ota_total_amount = COALESCE($2, ota_total_amount), updated_at = CURRENT_TIMESTAMP 
       WHERE id = $3`,
      [JSON.stringify(payload.raw_payload), payload.changes.total_amount || null, mapping.id]
    );
  }

  return { success: true, event: 'booking_modified' };
}

/**
 * Guest Journey Automation: sync WhatsApp welcome messages and create conversation history.
 */
async function sendWhatsAppWelcomeMessage(
  hotelId: string,
  guestId: string,
  guestName: string,
  guestPhone: string,
  bookingRef: string,
  checkIn: string,
  provider: ChannelProvider
): Promise<void> {
  const account = await getActiveWhatsAppAccount(hotelId);
  if (!account) return;

  // 1. Resolve or create a conversation record
  let conversationId: string;
  const convRes = await db.tenantQuery(
    hotelId,
    'SELECT id FROM conversations WHERE hotel_id = $1 AND guest_id = $2 AND platform = \'whatsapp\' LIMIT 1',
    [hotelId, guestId]
  );

  if (convRes.rows && convRes.rows.length > 0) {
    conversationId = convRes.rows[0].id;
  } else {
    const title = `WhatsApp chat with ${guestName}`;
    const insertConvRes = await db.tenantQuery(
      hotelId,
      `INSERT INTO conversations (hotel_id, guest_id, platform, status, responder_mode, title)
       VALUES ($1, $2, 'whatsapp', 'active', 'ai_handling', $3)
       RETURNING id`,
      [hotelId, guestId, title]
    );
    conversationId = insertConvRes.rows[0].id;
  }

  // 2. Format & send message
  const providerName = provider === 'booking_com' ? 'Booking.com' : (provider === 'agoda' ? 'Agoda' : 'OTA');
  const msgText = `Hello ${guestName}! Thank you for choosing us via ${providerName}. Your reservation is confirmed (Ref: ${bookingRef}) for check-in on ${checkIn}. I am Radha, your AI Concierge. Let me know if you need any assistance before or during your stay!`;

  const res = await sendWhatsAppMessage(hotelId, conversationId, guestPhone, {
    type: 'text',
    text: msgText
  });

  if (res && res.success) {
    // 3. Save message record in the database
    await saveMessage(conversationId, 'ai', 'Radha AI', msgText, null, {}, 'sent', null, `welcome_${bookingRef}`, hotelId);
    logger.info({ guestId, bookingRef }, 'Sent guest journey automated welcome message');
  }
}
