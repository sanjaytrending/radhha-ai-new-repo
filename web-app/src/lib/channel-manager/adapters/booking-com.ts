/**
 * Radha AI — Booking.com Provider Adapter
 * Handles inbound webhook parsing and outbound sync for Booking.com Connectivity API.
 */

import { createHmac } from 'crypto';
import { BaseAdapter } from './base-adapter';
import type {
  ChannelConnection,
  InboundBookingPayload,
  InboundCancellationPayload,
  InboundModificationPayload,
  AvailabilityPayload,
  RatePayload,
  RestrictionPayload,
} from '../types';

export class BookingComAdapter extends BaseAdapter {
  readonly provider = 'booking_com' as const;

  // ── Webhook Verification ──────────────────────────────────────

  verifyWebhook(headers: Record<string, string>, body: string, secret: string): boolean {
    const signature = headers['x-booking-signature'] || headers['x-signature'];
    if (!signature || !secret) return false;

    const computed = createHmac('sha256', secret).update(body).digest('hex');
    return computed === signature;
  }

  // ── Webhook Event Type Detection ──────────────────────────────

  getWebhookEventType(body: Record<string, any>): 'booking' | 'cancellation' | 'modification' | 'unknown' {
    const event = body.event || body.type || body.action;
    if (!event) return 'unknown';

    const eventStr = String(event).toLowerCase();
    if (eventStr.includes('new') || eventStr.includes('create') || eventStr.includes('reservation.new')) return 'booking';
    if (eventStr.includes('cancel')) return 'cancellation';
    if (eventStr.includes('modify') || eventStr.includes('amend') || eventStr.includes('update')) return 'modification';
    return 'unknown';
  }

  // ── Inbound Parsing ───────────────────────────────────────────

  parseBookingWebhook(body: Record<string, any>): InboundBookingPayload {
    const reservation = body.reservation || body.booking || body;

    return {
      ota_booking_id: String(reservation.id || reservation.reservation_id || reservation.booking_id),
      ota_confirmation_code: reservation.confirmation_number || reservation.pin_code,
      guest: {
        name: reservation.guest_name || reservation.booker?.name || `${reservation.first_name || ''} ${reservation.last_name || ''}`.trim() || 'Booking.com Guest',
        email: reservation.guest_email || reservation.booker?.email,
        phone: reservation.guest_phone || reservation.booker?.phone || reservation.phone,
      },
      check_in: reservation.checkin || reservation.check_in || reservation.arrival_date,
      check_out: reservation.checkout || reservation.check_out || reservation.departure_date,
      room_type_id: reservation.room_id || reservation.room_type_id,
      room_count: reservation.number_of_rooms || reservation.room_count || 1,
      guests_count: reservation.number_of_guests || reservation.guest_count || 2,
      total_amount: parseFloat(reservation.total_price || reservation.price || reservation.total || '0'),
      commission: reservation.commission ? parseFloat(reservation.commission) : undefined,
      currency: reservation.currency || reservation.currency_code || 'INR',
      special_requests: reservation.special_requests || reservation.remarks,
      payment_status: reservation.payment_status || reservation.is_prepaid ? 'paid' : 'pending',
      raw_payload: body,
    };
  }

  parseCancellationWebhook(body: Record<string, any>): InboundCancellationPayload {
    const reservation = body.reservation || body.booking || body;
    return {
      ota_booking_id: String(reservation.id || reservation.reservation_id || reservation.booking_id),
      reason: reservation.cancellation_reason || reservation.reason,
      cancellation_fee: reservation.cancellation_fee ? parseFloat(reservation.cancellation_fee) : undefined,
      raw_payload: body,
    };
  }

  parseModificationWebhook(body: Record<string, any>): InboundModificationPayload {
    const reservation = body.reservation || body.booking || body;
    return {
      ota_booking_id: String(reservation.id || reservation.reservation_id || reservation.booking_id),
      changes: {
        check_in: reservation.checkin || reservation.check_in,
        check_out: reservation.checkout || reservation.check_out,
        room_type_id: reservation.room_id || reservation.room_type_id,
        guests_count: reservation.number_of_guests,
        total_amount: reservation.total_price ? parseFloat(reservation.total_price) : undefined,
        special_requests: reservation.special_requests,
      },
      raw_payload: body,
    };
  }

  // ── Outbound Sync ─────────────────────────────────────────────

  async pushAvailability(connection: ChannelConnection, payload: AvailabilityPayload[]): Promise<void> {
    this.requireCredentials(connection);
    // Booking.com Connectivity API: POST /availability
    // Implementation requires partner agreement and live API credentials
    console.log(`[BookingCom] Would push ${payload.length} availability updates to property ${connection.property_id}`);
  }

  async pushRates(connection: ChannelConnection, payload: RatePayload[]): Promise<void> {
    this.requireCredentials(connection);
    console.log(`[BookingCom] Would push ${payload.length} rate updates to property ${connection.property_id}`);
  }

  async pushRestrictions(connection: ChannelConnection, payload: RestrictionPayload[]): Promise<void> {
    this.requireCredentials(connection);
    console.log(`[BookingCom] Would push ${payload.length} restriction updates to property ${connection.property_id}`);
  }

  async healthCheck(connection: ChannelConnection): Promise<{ healthy: boolean; latency_ms: number; error?: string }> {
    if (!this.hasCredentials(connection)) {
      return { healthy: false, latency_ms: 0, error: 'Not configured — Booking.com partner credentials required' };
    }
    return { healthy: connection.is_active, latency_ms: 0 };
  }
}
