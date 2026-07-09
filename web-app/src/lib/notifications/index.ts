/**
 * Radha AI — Centralized Notification System
 * Creates DB-backed notifications for dashboard display.
 * All callers use createNotification() — hotel_id is always supplied server-side.
 */

import { db } from '../db/client';

export type NotificationType =
  | 'booking_created'
  | 'booking_cancelled'
  | 'booking_updated'
  | 'takeover'
  | 'escalation'
  | 'job_completed'
  | 'job_failed'
  | 'system_alert'
  | 'payment_received'
  | 'payment_failed'
  | 'channel_sync_completed'
  | 'channel_sync_failed'
  | 'info';

export interface NotificationPayload {
  hotelId: string;
  type: NotificationType;
  message: string;
  entityType?: string;
  entityId?: string;
  metadata?: Record<string, any>;
}

/**
 * Inserts a notification into the database for the hotel dashboard.
 * Silently captures errors to avoid disrupting the calling operation.
 */
export async function createNotification(payload: NotificationPayload): Promise<void> {
  try {
    await db.tenantQuery(
      payload.hotelId,
      `INSERT INTO notifications (hotel_id, type, message, entity_type, entity_id, metadata)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [
        payload.hotelId,
        payload.type,
        payload.message,
        payload.entityType || null,
        payload.entityId || null,
        JSON.stringify(payload.metadata || {}),
      ]
    );
  } catch (err) {
    // Non-fatal — do not throw, log only
    console.error('[Notification Insert Failed]:', err);
  }
}

/**
 * Convenience: booking created notification.
 */
export async function notifyBookingCreated(
  hotelId: string,
  guestName: string,
  bookingId: string,
  roomType: string,
  checkIn: string
): Promise<void> {
  await createNotification({
    hotelId,
    type: 'booking_created',
    message: `New booking by ${guestName} for ${roomType} — Check-in: ${checkIn}`,
    entityType: 'bookings',
    entityId: bookingId,
    metadata: { guest_name: guestName, room_type: roomType, check_in: checkIn },
  });
}

/**
 * Convenience: booking cancelled notification.
 */
export async function notifyBookingCancelled(
  hotelId: string,
  guestName: string,
  bookingId: string
): Promise<void> {
  await createNotification({
    hotelId,
    type: 'booking_cancelled',
    message: `Booking cancelled by ${guestName} (Ref: ${bookingId.substring(0, 8).toUpperCase()})`,
    entityType: 'bookings',
    entityId: bookingId,
    metadata: { guest_name: guestName },
  });
}

/**
 * Convenience: human takeover notification.
 */
export async function notifyTakeover(
  hotelId: string,
  staffName: string,
  conversationId: string,
  guestName: string
): Promise<void> {
  await createNotification({
    hotelId,
    type: 'takeover',
    message: `${staffName} took over conversation with ${guestName}`,
    entityType: 'conversations',
    entityId: conversationId,
    metadata: { staff_name: staffName, guest_name: guestName },
  });
}

/**
 * Convenience: AI escalation notification.
 */
export async function notifyEscalation(
  hotelId: string,
  conversationId: string,
  guestName: string,
  reason: string
): Promise<void> {
  await createNotification({
    hotelId,
    type: 'escalation',
    message: `Escalation requested by ${guestName}: ${reason}`,
    entityType: 'conversations',
    entityId: conversationId,
    metadata: { guest_name: guestName, reason },
  });
}

/**
 * Convenience: background job completed notification.
 */
export async function notifyJobCompleted(
  hotelId: string,
  jobType: string,
  jobId: string
): Promise<void> {
  await createNotification({
    hotelId,
    type: 'job_completed',
    message: `Background job completed: ${jobType}`,
    entityType: 'background_jobs',
    entityId: jobId,
    metadata: { job_type: jobType },
  });
}

/**
 * Convenience: background job failed notification.
 */
export async function notifyJobFailed(
  hotelId: string,
  jobType: string,
  jobId: string,
  error: string
): Promise<void> {
  await createNotification({
    hotelId,
    type: 'job_failed',
    message: `Background job failed: ${jobType} — ${error.substring(0, 100)}`,
    entityType: 'background_jobs',
    entityId: jobId,
    metadata: { job_type: jobType, error },
  });
}

/**
 * Convenience: payment received notification.
 */
export async function notifyPaymentReceived(
  hotelId: string,
  guestName: string,
  amount: string,
  currency: string,
  paymentId: string
): Promise<void> {
  await createNotification({
    hotelId,
    type: 'payment_received',
    message: `Payment of ${currency} ${amount} received from ${guestName}`,
    entityType: 'payments',
    entityId: paymentId,
    metadata: { guest_name: guestName, amount, currency },
  });
}

/**
 * Convenience: channel sync failure notification.
 */
export async function notifyChannelSyncFailed(
  hotelId: string,
  provider: string,
  syncType: string,
  error: string
): Promise<void> {
  await createNotification({
    hotelId,
    type: 'channel_sync_failed',
    message: `OTA Sync failed for ${provider} (${syncType}) — ${error.substring(0, 100)}`,
    entityType: 'channel_sync_jobs',
    metadata: { provider, sync_type: syncType, error },
  });
}

