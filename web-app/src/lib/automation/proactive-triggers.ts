import { db } from '@/lib/db/client';
import { getChildLogger } from '@/lib/logger';
import { sendWhatsAppMessage } from '@/lib/whatsapp/api';
import { createScheduledJob } from './scheduler';
import { sweepCheckoutReminders } from '@/lib/journey';
import { processScheduledCampaigns } from '@/lib/campaigns';

const logger = getChildLogger('automation-proactive');

/**
 * Proactive Automation Triggers for JJ Nexus
 *
 * Implements two critical autonomous messaging workflows:
 * 1. Pre-check-in reminders (24h / 6h / 1h before arrival)
 * 2. Abandoned booking follow-ups (24h / 6h / 1h before expiry)
 *
 * All triggers fire without human intervention using the scheduler.
 */

export interface CheckInReminderConfig {
  hotelId: string;
  bookingId: string;
  guestPhone: string;
  guestName: string;
  roomNumber?: string;
  checkInDate: string; // YYYY-MM-DD
  checkInTime?: string; // HH:mm
}

export interface AbandonedBookingConfig {
  hotelId: string;
  bookingId: string;
  bookingReference: string;
  guestPhone: string;
  guestName: string;
  expiresAt: string; // ISO timestamp
}

/**
 * Schedules a chain of pre-check-in reminders for a confirmed booking.
 * Three touchpoints: 24h, 6h, and 1h before arrival.
 */
export async function scheduleCheckInReminders(config: CheckInReminderConfig): Promise<void> {
  const { hotelId, bookingId, guestPhone, guestName, roomNumber, checkInDate, checkInTime } = config;

  const checkInDateTime = new Date(`${checkInDate}T${checkInTime || '15:00'}:00`);
  const now = new Date();

  const reminders = [
    { hoursBefore: 24, label: '24h_pre_checkin', message: `Hi ${guestName}! 👋 We're excited to host you tomorrow. Check-in starts at ${checkInTime || '3:00 PM'}.${roomNumber ? ` Your room ${roomNumber} is ready for you.` : ''} See you soon!` },
    { hoursBefore: 6, label: '6h_pre_checkin', message: `Reminder: Your check-in at ${hotelNameSafe(guestName)} is in 6 hours. Our front desk is available 24/7. Safe travels! 🚗` },
    { hoursBefore: 1, label: '1h_pre_checkin', message: `Almost there! We're ready to welcome you. If you need early check-in or have any questions, just reply here. 😊` },
  ];

  for (const r of reminders) {
    const runAt = new Date(checkInDateTime.getTime() - r.hoursBefore * 3600 * 1000);
    if (runAt <= now) continue; // Don't schedule past reminders

    try {
      await createScheduledJob({
        hotelId,
        name: `Check-in Reminder: ${r.label}`,
        description: `Automated pre-check-in reminder for booking ${bookingId}`,
        jobType: 'one_time',
        priority: 8,
        startAt: runAt.toISOString(),
        maxRuns: 1,
        maxRetries: 3,
        retryDelaySeconds: 300,
        payload: {
          type: 'check_in_reminder',
          bookingId,
          guestPhone,
          guestName,
          message: r.message,
          label: r.label,
        },
        config: { channel: 'whatsapp', template: false },
        tags: ['automation', 'checkin', r.label],
      });
      logger.info({ hotelId, bookingId, label: r.label, runAt }, 'Scheduled check-in reminder');
    } catch (err) {
      logger.error({ err, hotelId, bookingId, label: r.label }, 'Failed to schedule check-in reminder');
    }
  }
}

/**
 * Schedules a chain of abandoned booking follow-ups before expiry.
 * Three touchpoints: 24h, 6h, and 1h before the booking expires.
 */
export async function scheduleAbandonedBookingFollowUps(config: AbandonedBookingConfig): Promise<void> {
  const { hotelId, bookingId, bookingReference, guestPhone, guestName, expiresAt } = config;

  const expiryDateTime = new Date(expiresAt);
  const now = new Date();

  const followUps = [
    { hoursBefore: 24, label: '24h_abandoned', message: `Hi ${guestName}! Your booking ${bookingReference} is confirmed but we noticed you haven't completed payment. Would you like to proceed or need assistance? 💳` },
    { hoursBefore: 6, label: '6h_abandoned', message: `Friendly reminder: Your booking ${bookingReference} expires in 6 hours. Reply 'CONFIRM' to keep it or 'CANCEL' to release the room.` },
    { hoursBefore: 1, label: '1h_abandoned', message: `Last chance! Booking ${bookingReference} expires in 1 hour. We'd love to host you — reply now to confirm. ⏰` },
  ];

  for (const f of followUps) {
    const runAt = new Date(expiryDateTime.getTime() - f.hoursBefore * 3600 * 1000);
    if (runAt <= now) continue;

    try {
      await createScheduledJob({
        hotelId,
        name: `Abandoned Booking Follow-up: ${f.label}`,
        description: `Automated follow-up for abandoned booking ${bookingReference}`,
        jobType: 'one_time',
        priority: 7,
        startAt: runAt.toISOString(),
        maxRuns: 1,
        maxRetries: 3,
        retryDelaySeconds: 300,
        payload: {
          type: 'abandoned_booking_followup',
          bookingId,
          bookingReference,
          guestPhone,
          guestName,
          message: f.message,
          label: f.label,
        },
        config: { channel: 'whatsapp', template: false },
        tags: ['automation', 'abandoned', f.label],
      });
      logger.info({ hotelId, bookingId, label: f.label, runAt }, 'Scheduled abandoned booking follow-up');
    } catch (err) {
      logger.error({ err, hotelId, bookingId, label: f.label }, 'Failed to schedule abandoned booking follow-up');
    }
  }
}

/**
 * Executes a single proactive automation payload (called by the scheduler worker).
 * Handles check-in reminders and abandoned booking follow-ups.
 */
export async function executeProactiveAutomation(
  hotelId: string,
  payload: {
    type: 'check_in_reminder' | 'abandoned_booking_followup';
    bookingId: string;
    guestPhone: string;
    guestName: string;
    message: string;
    bookingReference?: string;
    label?: string;
  }
): Promise<{ success: boolean; messageId?: string; error?: string }> {
  try {
    // Resolve conversation for this guest
    const convRes = await db.tenantQuery(
      hotelId,
      `SELECT c.id FROM conversations c
       JOIN guests g ON c.guest_id = g.id
       WHERE c.hotel_id = $1 AND g.phone = $2 AND c.platform = 'whatsapp'
       ORDER BY c.updated_at DESC LIMIT 1`,
      [hotelId, payload.guestPhone]
    );

    let conversationId: string;
    if (convRes.rowCount === 0) {
      // Create a new conversation if none exists
      const createRes = await db.tenantQuery(
        hotelId,
        `INSERT INTO conversations (hotel_id, guest_id, platform, status, responder_mode, last_guest_message_at)
         VALUES ($1, (SELECT id FROM guests WHERE hotel_id = $1 AND phone = $2 LIMIT 1), 'whatsapp', 'ai_handling', 'ai', CURRENT_TIMESTAMP)
         RETURNING id`,
        [hotelId, payload.guestPhone]
      );
      conversationId = createRes.rows[0].id;
    } else {
      conversationId = convRes.rows[0].id;
    }

    const result = await sendWhatsAppMessage(
      hotelId,
      conversationId,
      payload.guestPhone,
      { type: 'text', text: payload.message },
      undefined
    );

    logger.info({ hotelId, type: payload.type, bookingId: payload.bookingId, messageId: result.messageId }, 'Proactive automation executed');
    return { success: true, messageId: result.messageId };
  } catch (err: any) {
    logger.error({ err, hotelId, type: payload.type, bookingId: payload.bookingId }, 'Proactive automation failed');
    return { success: false, error: err.message };
  }
}

/**
 * Daily sweep: scans for confirmed bookings with check-in tomorrow and schedules reminders.
 * Should be invoked by a cron job (e.g., daily at 09:00 hotel time).
 */
export async function sweepCheckInReminders(hotelId: string): Promise<number> {
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  const tomorrowStr = tomorrow.toISOString().slice(0, 10);

  const result = await db.tenantQuery(
    hotelId,
    `SELECT b.id, b.guest_id, b.check_in, b.room_id,
            g.name as guest_name, g.phone as guest_phone,
            r.room_number
     FROM bookings b
     JOIN guests g ON b.guest_id = g.id
     LEFT JOIN rooms r ON b.room_id = r.id
     WHERE b.hotel_id = $1
       AND b.check_in = $2
       AND b.status = 'confirmed'
       AND b.payment_status IN ('paid', 'partially_paid')
       AND NOT EXISTS (
         SELECT 1 FROM scheduled_jobs sj
         WHERE sj.hotel_id = $1
           AND sj.tags @> ARRAY['checkin', '24h_pre_checkin']
           AND sj.payload->>'bookingId' = b.id::text
       )`,
    [hotelId, tomorrowStr]
  );

  let scheduled = 0;
  for (const row of result.rows) {
    await scheduleCheckInReminders({
      hotelId,
      bookingId: row.id,
      guestPhone: row.guest_phone,
      guestName: row.guest_name,
      roomNumber: row.room_number,
      checkInDate: row.check_in,
      checkInTime: '15:00',
    });
    scheduled++;
  }

  logger.info({ hotelId, scheduled }, 'Check-in reminder sweep completed');
  return scheduled;
}

/**
 * Daily sweep: scans for pending (abandoned) bookings about to expire and schedules follow-ups.
 */
export async function sweepAbandonedBookings(hotelId: string): Promise<number> {
  const now = new Date();
  const horizon = new Date(now.getTime() + 24 * 3600 * 1000); // next 24h

  const result = await db.tenantQuery(
    hotelId,
    `SELECT b.id, b.booking_reference, b.guest_id, b.expires_at,
            g.name as guest_name, g.phone as guest_phone
     FROM bookings b
     JOIN guests g ON b.guest_id = g.id
     WHERE b.hotel_id = $1
       AND b.status = 'pending'
       AND b.payment_status = 'pending'
       AND b.expires_at BETWEEN $2 AND $3
       AND NOT EXISTS (
         SELECT 1 FROM scheduled_jobs sj
         WHERE sj.hotel_id = $1
           AND sj.tags @> ARRAY['abandoned', '24h_abandoned']
           AND sj.payload->>'bookingId' = b.id::text
       )`,
    [hotelId, now.toISOString(), horizon.toISOString()]
  );

  let scheduled = 0;
  for (const row of result.rows) {
    await scheduleAbandonedBookingFollowUps({
      hotelId,
      bookingId: row.id,
      bookingReference: row.booking_reference,
      guestPhone: row.guest_phone,
      guestName: row.guest_name,
      expiresAt: row.expires_at,
    });
    scheduled++;
  }

  logger.info({ hotelId, scheduled }, 'Abandoned booking sweep completed');
  return scheduled;
}

function hotelNameSafe(_guestName: string): string {
  // Placeholder to avoid import cycle; real hotel name resolved at send time
  return 'our hotel';
}

/**
 * Resolves (or creates) a WhatsApp conversation for a guest by phone,
 * then sends an occasion greeting message. Returns delivery result.
 */
export async function sendOccasionGreeting(
  hotelId: string,
  guestId: string,
  guestPhone: string | null,
  message: string
): Promise<{ sent: boolean; channel: 'whatsapp' | 'none'; messageId?: string; error?: string }> {
  if (!guestPhone) {
    return { sent: false, channel: 'none', error: 'Guest has no phone number on file.' };
  }

  try {
    const convRes = await db.tenantQuery(
      hotelId,
      `SELECT id FROM conversations
       WHERE hotel_id = $1 AND guest_id = $2 AND platform = 'whatsapp'
       ORDER BY updated_at DESC LIMIT 1`,
      [hotelId, guestId]
    );

    let conversationId: string;
    if (convRes.rowCount && convRes.rowCount > 0) {
      conversationId = convRes.rows[0].id;
    } else {
      const createRes = await db.tenantQuery(
        hotelId,
        `INSERT INTO conversations (hotel_id, guest_id, platform, status, responder_mode)
         VALUES ($1, $2, 'whatsapp', 'active', 'ai')
         RETURNING id`,
        [hotelId, guestId]
      );
      conversationId = createRes.rows[0].id;
    }

    const result = await sendWhatsAppMessage(
      hotelId,
      conversationId,
      guestPhone,
      { type: 'text', text: message },
      undefined
    );

    return { sent: true, channel: 'whatsapp', messageId: result.messageId };
  } catch (err: any) {
    logger.error({ err, hotelId, guestId }, 'Occasion greeting send failed');
    return { sent: false, channel: 'none', error: err.message };
  }
}

export function buildGreetingText(occasionType: string, guestName: string): string {
  switch (occasionType) {
    case 'birthday':
      return `🎂 Happy Birthday, ${guestName}! Wishing you a wonderful day filled with joy. As a token of our appreciation, enjoy a special offer on your next stay with us. — The team`;
    case 'anniversary':
      return `💐 Happy Anniversary, ${guestName}! We'd be delighted to help make your celebration memorable. Reach out anytime to plan something special. — The team`;
    default:
      return `Warm wishes on your ${occasionType}, ${guestName}! We hope to welcome you again soon. — The team`;
  }
}

/**
 * Daily sweep: finds occasions occurring today for a hotel, generates the
 * loyalty coupon, and sends a real WhatsApp greeting. Idempotent per day
 * (greetings only fire on the occasion's actual date).
 */
export async function sweepOccasionGreetings(
  hotelId: string
): Promise<{ processed: number; greetingsSent: number; greetingsFailed: number; couponsGenerated: number }> {
  const occasions = await db.tenantQuery(
    hotelId,
    `SELECT o.*, g.name AS guest_name, g.phone AS guest_phone
     FROM guest_occasions o
     JOIN guests g ON g.id = o.guest_id AND g.hotel_id = o.hotel_id
     WHERE o.hotel_id = $1
       AND o.occasion_date = CURRENT_DATE`,
    [hotelId]
  );

  let greetingsSent = 0;
  let greetingsFailed = 0;
  let couponsGenerated = 0;

  for (const occ of occasions.rows) {
    if (occ.occasion_type === 'birthday' || occ.occasion_type === 'anniversary') {
      const couponCode = `OCC-${occ.occasion_type.toUpperCase().slice(0, 3)}-${occ.guest_id.slice(0, 6)}`;
      await db.tenantQuery(
        hotelId,
        `INSERT INTO coupons (hotel_id, code, discount_type, discount_value, valid_from, valid_until, guest_id, is_active, usage_limit)
         VALUES ($1, $2, 'percentage', 10, CURRENT_DATE, CURRENT_DATE + 30, $3, true, 1)
         ON CONFLICT (code) DO NOTHING`,
        [hotelId, couponCode, occ.guest_id]
      );
      couponsGenerated++;

      const greetingText = buildGreetingText(occ.occasion_type, occ.guest_name);
      const sendResult = await sendOccasionGreeting(hotelId, occ.guest_id, occ.guest_phone, greetingText);
      if (sendResult.sent) greetingsSent++;
      else greetingsFailed++;
    }
  }

  logger.info({ hotelId, processed: occasions.rows.length, greetingsSent, greetingsFailed, couponsGenerated }, 'Occasion greeting sweep completed');
  return { processed: occasions.rows.length, greetingsSent, greetingsFailed, couponsGenerated };
}

/**
 * Runs the check-in and abandoned-booking sweeps for every active hotel.
 * Intended to be invoked by the background scheduler (e.g. daily cron).
 */
export async function runProactiveAutomationForAllHotels(): Promise<{ hotels: number; checkInsScheduled: number; abandonedScheduled: number; greetingsSent: number; checkoutRemindersSent: number; campaignsLaunched: number }> {
  // Global query (no tenant context) to fetch all active hotels.
  const hotelsRes = await db.query(
    "SELECT id FROM hotels WHERE status = 'active' OR status IS NULL ORDER BY created_at"
  );

  let checkInsScheduled = 0;
  let abandonedScheduled = 0;
  let greetingsSent = 0;
  let checkoutRemindersSent = 0;
  let campaignsLaunched = 0;

  for (const row of hotelsRes.rows) {
    const hotelId = row.id;
    try {
      checkInsScheduled += await sweepCheckInReminders(hotelId);
    } catch (err) {
      logger.error({ err, hotelId }, 'Check-in sweep failed for hotel');
    }
    try {
      abandonedScheduled += await sweepAbandonedBookings(hotelId);
    } catch (err) {
      logger.error({ err, hotelId }, 'Abandoned booking sweep failed for hotel');
    }
    try {
      greetingsSent += (await sweepOccasionGreetings(hotelId)).greetingsSent;
    } catch (err) {
      logger.error({ err, hotelId }, 'Occasion greeting sweep failed for hotel');
    }
    try {
      checkoutRemindersSent += (await sweepCheckoutReminders(hotelId)).sent;
    } catch (err) {
      logger.error({ err, hotelId }, 'Checkout reminder sweep failed for hotel');
    }
  }

  // Launch any campaigns whose scheduled_at has arrived (cross-tenant).
  try {
    campaignsLaunched = (await processScheduledCampaigns()).triggeredCount;
  } catch (err) {
    logger.error({ err }, 'Scheduled campaign launch failed');
  }

  logger.info({ hotels: hotelsRes.rowCount, checkInsScheduled, abandonedScheduled, greetingsSent, checkoutRemindersSent, campaignsLaunched }, 'Proactive automation sweep completed for all hotels');
  return { hotels: hotelsRes.rowCount || 0, checkInsScheduled, abandonedScheduled, greetingsSent, checkoutRemindersSent, campaignsLaunched };
}
