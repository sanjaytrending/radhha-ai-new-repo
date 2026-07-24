import { db } from '../db/client';
import { sendWhatsAppMessage } from '../whatsapp/api';
import { getChildLogger } from '../logger';
import { saveMessage } from '../db';
import { tasks } from "@trigger.dev/sdk";
import { formatDateFriendly as formatDate } from '../utils/date';
import type { Booking, Hotel } from '../../types';

const logger = getChildLogger('guest-journey');

export type JourneyStage =
  | 'booking_confirmed'
  | 'pre_arrival_7d'
  | 'pre_arrival_3d'
  | 'pre_arrival_1d'
  | 'pre_arrival_morning'
  | 'digital_checkin_requested'
  | 'digital_checkin_completed'
  | 'room_ready'
  | 'during_stay'
  | 'checkout_1d'
  | 'checkout_morning'
  | 'post_checkout_thanks'
  | 'post_checkout_review'
  | 'post_checkout_offer';

interface BookingWithDetails {
  booking: Booking;
  hotel: Hotel;
  roomTypeName: string;
  guestName: string;
  guestPhone: string;
  guestEmail: string | null;
  roomNumber: string;
}

async function getBookingWithDetails(hotelId: string, bookingId: string): Promise<BookingWithDetails> {
  const query = `
    SELECT
      b.id, b.hotel_id, b.guest_id, b.room_id, b.booking_reference,
      b.check_in, b.check_out, b.status, b.subtotal, b.tax_amount,
      b.discount_amount, b.total_amount, b.payment_status, b.source,
      b.created_at, b.guest_name, b.guest_phone, b.guest_email, b.room_number,
      h.id AS h_id, h.name AS h_name, h.address AS h_address, h.settings AS h_settings,
      h.model_config AS h_model_config, h.created_at AS h_created_at,
      rt.name AS room_type_name
    FROM bookings b
    JOIN hotels h ON b.hotel_id = h.id
    JOIN rooms r ON b.room_id = r.id
    JOIN room_types rt ON r.room_type_id = rt.id
    WHERE b.id = $1 AND b.hotel_id = $2
  `;
  const result = await db.tenantQuery(hotelId, query, [bookingId, hotelId]);
  if (result.rowCount === 0) {
    throw new Error(`Booking ${bookingId} not found for hotel ${hotelId}`);
  }

  const row = result.rows[0];
  return {
    booking: {
      id: row.id,
      hotel_id: row.hotel_id,
      guest_id: row.guest_id,
      room_id: row.room_id,
      booking_reference: row.booking_reference,
      check_in: row.check_in,
      check_out: row.check_out,
      status: row.status,
      subtotal: row.subtotal,
      tax_amount: row.tax_amount,
      discount_amount: row.discount_amount,
      total_amount: row.total_amount,
      payment_status: row.payment_status,
      source: row.source,
      created_at: row.created_at,
      guest_name: row.guest_name,
      guest_phone: row.guest_phone,
      guest_email: row.guest_email,
      room_number: row.room_number,
    },
    hotel: {
      id: row.h_id,
      name: row.h_name,
      address: row.h_address,
      settings: row.h_settings || {},
      model_config: row.h_model_config || { provider: 'openai', model: 'gpt-4' },
      created_at: row.h_created_at,
    },
    roomTypeName: row.room_type_name,
    guestName: row.guest_name,
    guestPhone: row.guest_phone,
    guestEmail: row.guest_email,
    roomNumber: row.room_number,
  };
}

async function getOrCreateConversation(
  hotelId: string,
  guestId: string,
  guestPhone: string
): Promise<{ conversationId: string; phone: string }> {
  const findQuery = `
    SELECT id, status FROM conversations
    WHERE hotel_id = $1 AND guest_id = $2 AND platform = 'whatsapp'
    ORDER BY created_at DESC LIMIT 1
  `;
  const findRes = await db.tenantQuery(hotelId, findQuery, [hotelId, guestId]);

  if (findRes.rowCount && findRes.rowCount > 0) {
    return { conversationId: findRes.rows[0].id, phone: guestPhone };
  }

  const createRes = await db.tenantQuery(
    hotelId,
    `INSERT INTO conversations (hotel_id, guest_id, platform, status, responder_mode)
     VALUES ($1, $2, 'whatsapp', 'active', 'ai') RETURNING id`,
    [hotelId, guestId]
  );

  return { conversationId: createRes.rows[0].id, phone: guestPhone };
}



function googleMapsLink(address: string): string {
  return `https://maps.google.com/?q=${encodeURIComponent(address)}`;
}

export async function sendBookingConfirmation(
  hotelId: string,
  bookingId: string,
  conversationId: string
): Promise<{ success: boolean; messageId?: string }> {
  logger.info({ hotelId, bookingId, conversationId }, 'Sending booking confirmation');

  const { booking, hotel, roomTypeName, guestName, guestPhone } = await getBookingWithDetails(hotelId, bookingId);

  const hotelSettings = hotel.settings || {};
  const hotelPhone = hotelSettings.phone || '';
  const hotelEmail = hotelSettings.email || '';

  const message = [
    `✨ *Booking Confirmed!* ✨`,
    ``,
    `Dear ${guestName},`,
    ``,
    `Your reservation at *${hotel.name}* is confirmed.`,
    ``,
    `━━━━━━━━━━━━━━━━━`,
    `📋 *Reservation ID*: ${booking.booking_reference}`,
    `🏠 *Room Type*: ${roomTypeName} (Room ${booking.room_number})`,
    `📅 *Check-in*: ${formatDate(booking.check_in)}`,
    `📅 *Check-out*: ${formatDate(booking.check_out)}`,
    `💰 *Total*: $${Number(booking.total_amount).toFixed(2)}`,
    `📊 *Payment Status*: ${booking.payment_status}`,
    `━━━━━━━━━━━━━━━━━`,
    ``,
    `📍 *Address*: ${hotel.address || 'N/A'}`,
    `🗺️ *Map*: ${hotel.address ? googleMapsLink(hotel.address) : 'N/A'}`,
    ``,
    ...(hotelPhone ? [`📞 *Contact*: ${hotelPhone}`] : []),
    ...(hotelEmail ? [`📧 *Email*: ${hotelEmail}`] : []),
    ``,
    `🤖 *Need help?* I'm your AI assistant, available 24/7 to answer questions about your stay.`,
    `Just reply to this message anytime!`,
    ``,
    `We look forward to welcoming you! 🏨`,
  ].join('\n');

  try {
    await saveMessage(conversationId, 'ai', 'System Outbound', `Booking Confirmation: ${booking.booking_reference}`, null, {}, 'queued', null, null, hotelId);

    const result = await sendWhatsAppMessage(
      hotelId,
      conversationId,
      guestPhone,
      { type: 'text', text: message }
    );

    logger.info({ bookingId, messageId: result.messageId }, 'Booking confirmation sent successfully');
    return { success: true, messageId: result.messageId };
  } catch (err: any) {
    logger.error({ err, hotelId, bookingId }, 'Failed to send booking confirmation');
    throw err;
  }
}

export async function schedulePreArrival(hotelId: string, bookingId: string): Promise<void> {
  logger.info({ hotelId, bookingId }, 'Scheduling pre-arrival messages');

  const { booking } = await getBookingWithDetails(hotelId, bookingId);
  const checkIn = new Date(booking.check_in);
  const now = Date.now();

  const scheduleAt = (daysBefore: number, hour: number = 9): number | null => {
    const target = new Date(checkIn);
    target.setDate(target.getDate() - daysBefore);
    target.setHours(hour, 0, 0, 0);
    const ms = target.getTime() - now;
    return ms > 0 ? ms : null;
  };

  const delays = [
    { id: 'pre-arrival-7d', daysBefore: 7, ms: scheduleAt(7) },
    { id: 'pre-arrival-3d', daysBefore: 3, ms: scheduleAt(3) },
    { id: 'pre-arrival-1d', daysBefore: 1, ms: scheduleAt(1) },
    { id: 'pre-arrival-morning', daysBefore: 0, ms: scheduleAt(0, 9) },
  ];

  for (const d of delays) {
    if (d.ms === null) continue;
    try {
      await tasks.trigger(d.id, {
        hotelId,
        bookingId,
      }, {
        delay: { milliseconds: d.ms },
      } as any);
      logger.info(`Scheduled ${d.id} for booking ${bookingId}`);
    } catch (err: any) {
      logger.error({ err, taskId: d.id }, `Failed to schedule ${d.id}`);
    }
  }
}

export async function requestDigitalCheckIn(
  hotelId: string,
  conversationId: string,
  bookingId: string,
  guestId: string
): Promise<void> {
  logger.info({ hotelId, bookingId, guestId }, 'Requesting digital check-in');

  const { booking, hotel, guestName, guestPhone, roomTypeName } = await getBookingWithDetails(hotelId, bookingId);

  const message = [
    `🏨 *Digital Check-in - ${hotel.name}*`,
    ``,
    `Hi ${guestName}! Your ${roomTypeName} is almost ready.`,
    ``,
    `To make your check-in smooth, please reply with:`,
    ``,
    `1️⃣ *ID/Passport* - Share your ID number or upload a photo`,
    `2️⃣ *Nationality* - Your country of residence`,
    `3️⃣ *ETA* - Your expected arrival time`,
    `4️⃣ *Special Requests* - Any preferences (floor, extra pillows, etc.)`,
    ``,
    `You can also just reply with the details one at a time.`,
    ``,
    `🚗 *Parking*: Available on-site`,
    `🕐 *Check-in Time*: From 3:00 PM`,
  ].join('\n');

  try {
    const result = await sendWhatsAppMessage(
      hotelId,
      conversationId,
      guestPhone,
      { type: 'text', text: message }
    );

    await db.tenantQuery(
      hotelId,
      `INSERT INTO guest_preferences (guest_id, hotel_id, special_requests)
       VALUES ($1, $2, 'Digital check-in requested')
       ON CONFLICT (guest_id, hotel_id) DO UPDATE SET
         special_requests = CONCAT(COALESCE(guest_preferences.special_requests, ''), '; Digital check-in requested'),
         updated_at = CURRENT_TIMESTAMP`,
      [guestId, hotelId]
    );

    logger.info({ messageId: result.messageId }, 'Digital check-in request sent');
  } catch (err: any) {
    logger.error({ err, hotelId, bookingId }, 'Failed to request digital check-in');
    throw err;
  }
}

export async function sendRoomReadyNotification(
  hotelId: string,
  conversationId: string,
  bookingId: string
): Promise<void> {
  logger.info({ hotelId, bookingId }, 'Sending room ready notification');

  const { booking, hotel, roomTypeName, guestName, guestPhone, roomNumber } = await getBookingWithDetails(hotelId, bookingId);

  const hotelSettings = hotel.settings || {};
  const wifiSSID = hotelSettings.wifi_ssid || `Guest-${hotel.name}`;
  const wifiPassword = hotelSettings.wifi_password || 'welcome123';
  const breakfastTiming = hotelSettings.breakfast_timing || '7:30 AM - 10:30 AM';
  const emergencyContact = hotelSettings.emergency_contact || hotelSettings.phone || 'Reception';

  const message = [
    `✅ *Your Room is Ready!*`,
    ``,
    `Welcome to *${hotel.name}*, ${guestName}!`,
    ``,
    `━━━━━━━━━━━━━━━━━`,
    `🔑 *Room Number*: ${roomNumber}`,
    `🏠 *Type*: ${roomTypeName}`,
    `━━━━━━━━━━━━━━━━━`,
    ``,
    `📶 *Wi-Fi Access*`,
    `SSID: ${wifiSSID}`,
    `Password: ${wifiPassword}`,
    ``,
    `🍳 *Breakfast*: ${breakfastTiming}`,
    `📍 *Restaurant*: Ground Floor, Lobby Level`,
    ``,
    `🏊 *Pool Hours*: 7:00 AM - 9:00 PM`,
    `💪 *Gym*: 6:00 AM - 10:00 PM (3rd Floor)`,
    `🧖 *Spa*: 9:00 AM - 8:00 PM (Book via concierge)`,
    ``,
    `🆘 *Emergency Contact*: ${emergencyContact}`,
    ``,
    `Need anything? Just reply and I'll help!`,
  ].join('\n');

  try {
    const result = await sendWhatsAppMessage(
      hotelId,
      conversationId,
      guestPhone,
      { type: 'text', text: message }
    );

    logger.info({ messageId: result.messageId, roomNumber }, 'Room ready notification sent');
  } catch (err: any) {
    logger.error({ err, hotelId, bookingId }, 'Failed to send room ready notification');
    throw err;
  }
}

export async function handleGuestRequest(
  hotelId: string,
  conversationId: string,
  guestId: string,
  requestType: 'housekeeping' | 'maintenance' | 'restaurant' | 'spa' | 'other',
  description: string,
  extraParams?: Record<string, any>
): Promise<{ success: boolean; ticketId?: string }> {
  logger.info({ hotelId, conversationId, guestId, requestType }, 'Handling guest request');

  const { createHousekeepingTask, createMaintenanceTicket, createRestaurantBooking, createSpaBooking } = await import('./requests');

  switch (requestType) {
    case 'housekeeping': {
      const roomId = extraParams?.roomId || '';
      const taskType = extraParams?.taskType || 'cleaning';
      const ticketId = await createHousekeepingTask(
        hotelId, conversationId, guestId, roomId, taskType, description
      );
      return { success: true, ticketId };
    }
    case 'maintenance': {
      const roomId = extraParams?.roomId || '';
      const category = extraParams?.category || 'other';
      const priority = extraParams?.priority || 'medium';
      const ticketId = await createMaintenanceTicket(
        hotelId, conversationId, guestId, roomId, category, description, priority
      );
      return { success: true, ticketId };
    }
    case 'restaurant': {
      const date = extraParams?.date || '';
      const time = extraParams?.time || '';
      const partySize = extraParams?.partySize || 2;
      const preferences = extraParams?.preferences || '';
      await createRestaurantBooking(hotelId, conversationId, guestId, date, time, partySize, preferences);
      return { success: true };
    }
    case 'spa': {
      const treatmentType = extraParams?.treatmentType || '';
      const date = extraParams?.date || '';
      const time = extraParams?.time || '';
      await createSpaBooking(hotelId, conversationId, guestId, treatmentType, date, time);
      return { success: true };
    }
    default:
      throw new Error(`Unknown request type: ${requestType}`);
  }
}

export async function sendCheckoutReminder(
  hotelId: string,
  bookingId: string,
  conversationId: string
): Promise<void> {
  logger.info({ hotelId, bookingId }, 'Sending checkout reminder');

  const { booking, hotel, guestName, guestPhone } = await getBookingWithDetails(hotelId, bookingId);

  const hasBalance = booking.payment_status === 'pending' || booking.payment_status === 'partially_refunded';

  const message = [
    `🛫 *Checkout Reminder*`,
    ``,
    `Dear ${guestName},`,
    ``,
    `Your checkout from *${hotel.name}* is tomorrow.`,
    ``,
    `━━━━━━━━━━━━━━━━━`,
    `🔑 *Room*: ${booking.room_number}`,
    `📅 *Checkout Date*: ${formatDate(booking.check_out)}`,
    `⏰ *Checkout Time*: 11:00 AM`,
    `━━━━━━━━━━━━━━━━━`,
    ``,
    `📋 *Bill Summary*`,
    `Total Amount: $${Number(booking.total_amount).toFixed(2)}`,
    `Status: ${booking.payment_status}`,
    ...(hasBalance ? [`\n⚠️ *Pending Payment*: Please settle at reception or pay online.`] : []),
    ``,
    `🛎️ *Services*`,
    `• Luggage storage available`,
    `• Airport taxi can be arranged`,
    `• Late checkout available (charges may apply)`,
    ``,
    `💬 *How was your stay?* Please reply with your feedback!`,
  ].join('\n');

  try {
    const result = await sendWhatsAppMessage(
      hotelId,
      conversationId,
      guestPhone,
      { type: 'text', text: message }
    );

    logger.info({ messageId: result.messageId }, 'Checkout reminder sent');
  } catch (err: any) {
    logger.error({ err, hotelId, bookingId }, 'Failed to send checkout reminder');
    throw err;
  }
}

export async function sendPostCheckout(
  hotelId: string,
  bookingId: string,
  conversationId: string,
  guestId: string
): Promise<void> {
  logger.info({ hotelId, bookingId }, 'Sending post-checkout messages');

  const { booking, hotel, guestName, guestPhone } = await getBookingWithDetails(hotelId, bookingId);

  const thankYouMsg = [
    `🙏 *Thank You for Staying with Us!*`,
    ``,
    `Dear ${guestName},`,
    ``,
    `It was a pleasure having you at *${hotel.name}*.`,
    ``,
    `We hope you had a wonderful time and look forward to welcoming you again!`,
    ``,
    `🌟 *Leave a Review*`,
    `Share your experience and help us improve:`,
    `https://review.hotel.com/${hotel.id}/${booking.booking_reference}`,
    ``,
    `🎉 *Special Offer Just for You!*`,
    `Book your next stay within 30 days and get *15% off*!`,
    `Use code: *WELCOMEBACK15*`,
    ``,
    `Safe travels! 🏨✨`,
  ].join('\n');

  try {
    const result = await sendWhatsAppMessage(
      hotelId,
      conversationId,
      guestPhone,
      { type: 'text', text: thankYouMsg }
    );

    const couponCode = `RETURN${Math.random().toString(36).substring(2, 8).toUpperCase()}`;
    const validFrom = new Date();
    const validUntil = new Date();
    validUntil.setMonth(validUntil.getMonth() + 3);

    await db.tenantQuery(
      hotelId,
      `INSERT INTO coupons (hotel_id, code, discount_type, discount_value, usage_limit, valid_from, valid_until, guest_id, is_active)
       VALUES ($1, $2, 'percentage', 15.00, 1, $3, $4, $5, TRUE)`,
      [hotelId, couponCode, validFrom.toISOString(), validUntil.toISOString(), guestId]
    );

    await db.tenantQuery(
      hotelId,
      `INSERT INTO guest_preferences (guest_id, hotel_id, special_requests)
       VALUES ($1, $2, 'Post-checkout: loyalty coupon sent')
       ON CONFLICT (guest_id, hotel_id) DO UPDATE SET
         special_requests = CONCAT(COALESCE(guest_preferences.special_requests, ''), '; Post-checkout: loyalty coupon sent'),
         updated_at = CURRENT_TIMESTAMP`,
      [guestId, hotelId]
    );

    // Auto-accrue stay-completion loyalty points (non-fatal, idempotent).
    try {
      const { awardBookingPoints } = await import('../loyalty');
      await awardBookingPoints(hotelId, guestId, booking.total_amount, bookingId, 'stay_completed');
    } catch (loyaltyErr: any) {
      logger.warn({ loyaltyErr, hotelId, bookingId }, 'Stay-completion loyalty accrual failed (non-fatal)');
    }

    logger.info({ messageId: result.messageId, couponCode }, 'Post-checkout messages sent');
  } catch (err: any) {
    logger.error({ err, hotelId, bookingId }, 'Failed to send post-checkout messages');
    throw err;
  }
}

export async function sendFeedbackRequest(
  hotelId: string,
  conversationId: string,
  bookingId: string
): Promise<void> {
  logger.info({ hotelId, bookingId }, 'Sending feedback request');

  const { booking, hotel, guestName, guestPhone } = await getBookingWithDetails(hotelId, bookingId);

  const message = [
    `💬 *We Value Your Feedback!*`,
    ``,
    `Hi ${guestName},`,
    ``,
    `We'd love to hear about your experience at *${hotel.name}*.`,
    ``,
    `Please rate the following (1-5):`,
    ``,
    `⭐ *Overall Experience*`,
    `🛏️ *Room Comfort*`,
    `🍽️ *Food & Dining*`,
    `👨‍💼 *Staff Service*`,
    `🧹 *Cleanliness*`,
    ``,
    `Or simply reply with your thoughts.`,
    ``,
    `Your feedback helps us serve you better! 🙏`,
  ].join('\n');

  try {
    const result = await sendWhatsAppMessage(
      hotelId,
      conversationId,
      guestPhone,
      { type: 'text', text: message }
    );

    logger.info({ messageId: result.messageId }, 'Feedback request sent');
  } catch (err: any) {
    logger.error({ err, hotelId, bookingId }, 'Failed to send feedback request');
    throw err;
  }
}

/**
 * Daily sweep: finds bookings checking out on the target date (default tomorrow)
 * and sends an automated checkout reminder. Resolves or creates the guest's
 * WhatsApp conversation so the reminder always reaches them.
 */
export async function sweepCheckoutReminders(
  hotelId: string,
  targetDate?: string
): Promise<{ processed: number; sent: number; failed: number }> {
  const checkoutDate = targetDate || (() => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    return d.toISOString().slice(0, 10);
  })();

  const result = await db.tenantQuery(
    hotelId,
    `SELECT b.id, b.guest_id, b.room_number, b.payment_status, g.phone AS guest_phone
     FROM bookings b
     JOIN guests g ON g.id = b.guest_id AND g.hotel_id = b.hotel_id
     WHERE b.hotel_id = $1
       AND b.check_out = $2
       AND b.status IN ('confirmed', 'checked_in')
       AND NOT EXISTS (
         SELECT 1 FROM scheduled_jobs sj
         WHERE sj.hotel_id = $1
           AND sj.tags @> ARRAY['checkout_reminder']
           AND sj.payload->>'bookingId' = b.id::text
       )`,
    [hotelId, checkoutDate]
  );

  let sent = 0;
  let failed = 0;

  for (const row of result.rows) {
    try {
      const { conversationId } = await getOrCreateConversation(hotelId, row.guest_id, row.guest_phone);
      await sendCheckoutReminder(hotelId, row.id, conversationId);
      sent++;
    } catch (err: any) {
      logger.error({ err, hotelId, bookingId: row.id }, 'Checkout reminder failed for booking');
      failed++;
    }
  }

  logger.info({ hotelId, checkoutDate, processed: result.rows.length, sent, failed }, 'Checkout reminder sweep completed');
  return { processed: result.rows.length, sent, failed };
}

/**
 * Daily housekeeping turnover sweep. For every room with a booking checking out
 * on the target date (default today), creates a housekeeping cleaning task so
 * the room is turned over for the next guest. Idempotent: a room that already
 * has an auto-turnover task created today is skipped.
 *
 * Reuses the same NOT EXISTS dedup pattern as sweepCheckoutReminders and the
 * housekeeping_tasks table (task_type constrained to the existing enum, so we
 * use 'cleaning'). Safe to run repeatedly from the background scheduler.
 */
export async function sweepHousekeepingTurnover(
  hotelId: string,
  targetDate?: string
): Promise<{ processed: number; created: number }> {
  const checkoutDate = targetDate || new Date().toISOString().slice(0, 10);

  const result = await db.tenantQuery(
    hotelId,
    `SELECT b.id AS booking_id, b.room_id, b.guest_id, b.room_number
     FROM bookings b
     WHERE b.hotel_id = $1
       AND b.check_out = $2
       AND b.room_id IS NOT NULL
       AND b.status IN ('confirmed', 'checked_in', 'checked_out')
       AND NOT EXISTS (
         SELECT 1 FROM housekeeping_tasks hk
         WHERE hk.hotel_id = $1
           AND hk.room_id = b.room_id
           AND hk.notes LIKE 'Auto-turnover:%'
           AND hk.created_at::date = CURRENT_DATE
       )`,
    [hotelId, checkoutDate]
  );

  let created = 0;
  for (const row of result.rows) {
    try {
      await db.tenantQuery(
        hotelId,
        `INSERT INTO housekeeping_tasks (hotel_id, room_id, guest_id, task_type, priority, status, notes)
         VALUES ($1, $2, $3, 'cleaning', 'high', 'pending', $4)`,
        [hotelId, row.room_id, row.guest_id || null, `Auto-turnover: checkout ${checkoutDate}, room ${row.room_number || row.room_id}`]
      );
      created++;
    } catch (err: any) {
      logger.error({ err, hotelId, roomId: row.room_id }, 'Housekeeping turnover task creation failed');
    }
  }

  logger.info({ hotelId, checkoutDate, processed: result.rows.length, created }, 'Housekeeping turnover sweep completed');
  return { processed: result.rows.length, created };
}
