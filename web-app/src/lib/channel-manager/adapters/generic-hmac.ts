/**
 * Radha AI — Generic HMAC Provider Adapter
 * Used for Indian OTAs (MakeMyTrip, Goibibo, Yatra, Trip.com) that use HMAC-SHA256 auth.
 * Each provider can subclass this for custom payload parsing.
 */

import { createHmac } from 'crypto';
import { BaseAdapter } from './base-adapter';
import type {
  ChannelProvider,
  ChannelConnection,
  InboundBookingPayload,
  InboundCancellationPayload,
  InboundModificationPayload,
  AvailabilityPayload,
  RatePayload,
  RestrictionPayload,
} from '../types';

export class GenericHmacAdapter extends BaseAdapter {
  readonly provider: ChannelProvider;
  private readonly displayName: string;

  constructor(provider: ChannelProvider, displayName: string) {
    super();
    this.provider = provider;
    this.displayName = displayName;
  }

  // ── Webhook Verification (HMAC-SHA256) ────────────────────────

  verifyWebhook(headers: Record<string, string>, body: string, secret: string): boolean {
    const signature = headers['x-signature'] || headers['x-hmac-signature'] || headers['x-webhook-signature'];
    if (!signature || !secret) return false;

    const computed = createHmac('sha256', secret).update(body).digest('hex');
    return computed === signature;
  }

  // ── Webhook Event Type Detection ──────────────────────────────

  getWebhookEventType(body: Record<string, any>): 'booking' | 'cancellation' | 'modification' | 'unknown' {
    const event = body.event || body.type || body.action || body.event_type;
    if (!event) return 'unknown';

    const eventStr = String(event).toLowerCase();
    if (eventStr.includes('new') || eventStr.includes('create') || eventStr.includes('book')) return 'booking';
    if (eventStr.includes('cancel')) return 'cancellation';
    if (eventStr.includes('modify') || eventStr.includes('update') || eventStr.includes('amend')) return 'modification';
    return 'unknown';
  }

  // ── Inbound Parsing (Generic) ─────────────────────────────────

  parseBookingWebhook(body: Record<string, any>): InboundBookingPayload {
    const booking = body.booking || body.reservation || body.data || body;

    return {
      ota_booking_id: String(booking.booking_id || booking.reservation_id || booking.id),
      ota_confirmation_code: booking.confirmation_number || booking.confirmation_code,
      guest: {
        name: booking.guest_name || booking.customer_name || `${booking.first_name || ''} ${booking.last_name || ''}`.trim() || `${this.displayName} Guest`,
        email: booking.guest_email || booking.customer_email || booking.email,
        phone: booking.guest_phone || booking.customer_phone || booking.phone || booking.mobile,
      },
      check_in: booking.check_in || booking.checkin || booking.checkin_date || booking.arrival_date,
      check_out: booking.check_out || booking.checkout || booking.checkout_date || booking.departure_date,
      room_type_id: booking.room_type_id || booking.room_id || booking.room_category_id,
      room_count: booking.room_count || booking.no_of_rooms || booking.number_of_rooms || 1,
      guests_count: booking.guests_count || booking.no_of_guests || booking.pax || 2,
      total_amount: parseFloat(booking.total_amount || booking.total_price || booking.amount || '0'),
      commission: booking.commission ? parseFloat(booking.commission) : undefined,
      currency: booking.currency || booking.currency_code || 'INR',
      special_requests: booking.special_requests || booking.remarks || booking.notes,
      payment_status: booking.payment_status || 'pending',
      raw_payload: body,
    };
  }

  parseCancellationWebhook(body: Record<string, any>): InboundCancellationPayload {
    const booking = body.booking || body.reservation || body.data || body;
    return {
      ota_booking_id: String(booking.booking_id || booking.reservation_id || booking.id),
      reason: booking.cancellation_reason || booking.reason || booking.cancel_reason,
      cancellation_fee: booking.cancellation_fee ? parseFloat(booking.cancellation_fee) : undefined,
      raw_payload: body,
    };
  }

  parseModificationWebhook(body: Record<string, any>): InboundModificationPayload {
    const booking = body.booking || body.reservation || body.data || body;
    return {
      ota_booking_id: String(booking.booking_id || booking.reservation_id || booking.id),
      changes: {
        check_in: booking.check_in || booking.checkin,
        check_out: booking.check_out || booking.checkout,
        room_type_id: booking.room_type_id,
        guests_count: booking.guests_count || booking.no_of_guests,
        total_amount: booking.total_amount ? parseFloat(booking.total_amount) : undefined,
        special_requests: booking.special_requests,
      },
      raw_payload: body,
    };
  }

  // ── Outbound Sync ─────────────────────────────────────────────

  async pushAvailability(connection: ChannelConnection, payload: AvailabilityPayload[]): Promise<void> {
    this.requireCredentials(connection);
    console.log(`[${this.displayName}] Would push ${payload.length} availability updates to property ${connection.property_id}`);
  }

  async pushRates(connection: ChannelConnection, payload: RatePayload[]): Promise<void> {
    this.requireCredentials(connection);
    console.log(`[${this.displayName}] Would push ${payload.length} rate updates to property ${connection.property_id}`);
  }

  async pushRestrictions(connection: ChannelConnection, payload: RestrictionPayload[]): Promise<void> {
    this.requireCredentials(connection);
    console.log(`[${this.displayName}] Would push ${payload.length} restriction updates to property ${connection.property_id}`);
  }

  async healthCheck(connection: ChannelConnection): Promise<{ healthy: boolean; latency_ms: number; error?: string }> {
    if (!this.hasCredentials(connection)) {
      return { healthy: false, latency_ms: 0, error: `Not configured — ${this.displayName} partner credentials required` };
    }
    return { healthy: connection.is_active, latency_ms: 0 };
  }
}
