/**
 * Radha AI — Agoda Provider Adapter
 * Handles inbound webhook parsing and outbound sync for Agoda YCS API.
 */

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

export class AgodaAdapter extends BaseAdapter {
  readonly provider = 'agoda' as const;

  // ── Webhook Verification (Bearer Token) ───────────────────────

  verifyWebhook(headers: Record<string, string>, _body: string, secret: string): boolean {
    const auth = headers['authorization'] || headers['Authorization'];
    if (!auth || !secret) return false;
    return auth === `Bearer ${secret}`;
  }

  // ── Webhook Event Type Detection ──────────────────────────────

  getWebhookEventType(body: Record<string, any>): 'booking' | 'cancellation' | 'modification' | 'unknown' {
    const event = body.event_type || body.type || body.action;
    if (!event) return 'unknown';

    const eventStr = String(event).toLowerCase();
    if (eventStr.includes('new') || eventStr.includes('booking') || eventStr === 'reservation') return 'booking';
    if (eventStr.includes('cancel')) return 'cancellation';
    if (eventStr.includes('modify') || eventStr.includes('amend')) return 'modification';
    return 'unknown';
  }

  // ── Inbound Parsing ───────────────────────────────────────────

  parseBookingWebhook(body: Record<string, any>): InboundBookingPayload {
    const booking = body.booking || body.reservation || body;

    return {
      ota_booking_id: String(booking.booking_id || booking.id || booking.agoda_booking_id),
      ota_confirmation_code: booking.confirmation_id || booking.ref_number,
      guest: {
        name: booking.guest_name || `${booking.first_name || ''} ${booking.last_name || ''}`.trim() || 'Agoda Guest',
        email: booking.guest_email || booking.email,
        phone: booking.guest_phone || booking.phone,
      },
      check_in: booking.check_in || booking.checkin_date,
      check_out: booking.check_out || booking.checkout_date,
      room_type_id: booking.room_type_id || booking.room_id,
      room_count: booking.no_of_rooms || booking.room_count || 1,
      guests_count: booking.no_of_guests || booking.pax || 2,
      total_amount: parseFloat(booking.total_amount || booking.price || '0'),
      commission: booking.commission ? parseFloat(booking.commission) : undefined,
      currency: booking.currency || 'INR',
      special_requests: booking.special_request || booking.remarks,
      payment_status: booking.payment_type === 'prepaid' ? 'paid' : 'pending',
      raw_payload: body,
    };
  }

  parseCancellationWebhook(body: Record<string, any>): InboundCancellationPayload {
    const booking = body.booking || body.reservation || body;
    return {
      ota_booking_id: String(booking.booking_id || booking.id),
      reason: booking.cancellation_reason || booking.reason,
      cancellation_fee: booking.penalty ? parseFloat(booking.penalty) : undefined,
      raw_payload: body,
    };
  }

  parseModificationWebhook(body: Record<string, any>): InboundModificationPayload {
    const booking = body.booking || body.reservation || body;
    return {
      ota_booking_id: String(booking.booking_id || booking.id),
      changes: {
        check_in: booking.check_in || booking.checkin_date,
        check_out: booking.check_out || booking.checkout_date,
        room_type_id: booking.room_type_id,
        guests_count: booking.no_of_guests,
        total_amount: booking.total_amount ? parseFloat(booking.total_amount) : undefined,
        special_requests: booking.special_request,
      },
      raw_payload: body,
    };
  }

  // ── Outbound Sync ─────────────────────────────────────────────

  async pushAvailability(connection: ChannelConnection, payload: AvailabilityPayload[]): Promise<void> {
    this.requireCredentials(connection);
    console.log(`[Agoda] Would push ${payload.length} availability updates to property ${connection.property_id}`);
  }

  async pushRates(connection: ChannelConnection, payload: RatePayload[]): Promise<void> {
    this.requireCredentials(connection);
    console.log(`[Agoda] Would push ${payload.length} rate updates to property ${connection.property_id}`);
  }

  async pushRestrictions(connection: ChannelConnection, payload: RestrictionPayload[]): Promise<void> {
    this.requireCredentials(connection);
    console.log(`[Agoda] Would push ${payload.length} restriction updates to property ${connection.property_id}`);
  }

  async healthCheck(connection: ChannelConnection): Promise<{ healthy: boolean; latency_ms: number; error?: string }> {
    if (!this.hasCredentials(connection)) {
      return { healthy: false, latency_ms: 0, error: 'Not configured — Agoda YCS credentials required' };
    }
    return { healthy: connection.is_active, latency_ms: 0 };
  }
}
