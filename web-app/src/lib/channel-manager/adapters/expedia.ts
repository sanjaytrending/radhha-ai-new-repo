/**
 * Radha AI — Expedia Provider Adapter
 * Handles inbound webhook parsing and outbound sync for Expedia EPS (Rapid) API.
 * Hotels.com shares the Expedia infrastructure.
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

export class ExpediaAdapter extends BaseAdapter {
  readonly provider = 'expedia' as const;

  // ── Webhook Verification (Bearer Token) ───────────────────────

  verifyWebhook(headers: Record<string, string>, _body: string, secret: string): boolean {
    const auth = headers['authorization'] || headers['Authorization'];
    if (!auth || !secret) return false;
    return auth === `Bearer ${secret}`;
  }

  // ── Webhook Event Type Detection ──────────────────────────────

  getWebhookEventType(body: Record<string, any>): 'booking' | 'cancellation' | 'modification' | 'unknown' {
    const event = body.event_type || body.notification_type || body.type;
    if (!event) return 'unknown';

    const eventStr = String(event).toLowerCase();
    if (eventStr.includes('confirm') || eventStr.includes('new') || eventStr.includes('book')) return 'booking';
    if (eventStr.includes('cancel')) return 'cancellation';
    if (eventStr.includes('modify') || eventStr.includes('change')) return 'modification';
    return 'unknown';
  }

  // ── Inbound Parsing ───────────────────────────────────────────

  parseBookingWebhook(body: Record<string, any>): InboundBookingPayload {
    const reservation = body.reservation || body.booking || body;

    return {
      ota_booking_id: String(reservation.confirmation_number || reservation.itinerary_id || reservation.id),
      ota_confirmation_code: reservation.confirmation_number || reservation.booking_confirmation,
      guest: {
        name: reservation.primary_contact?.name || reservation.guest_name || `${reservation.first_name || ''} ${reservation.last_name || ''}`.trim() || 'Expedia Guest',
        email: reservation.primary_contact?.email || reservation.email,
        phone: reservation.primary_contact?.phone || reservation.phone,
      },
      check_in: reservation.check_in || reservation.checkin,
      check_out: reservation.check_out || reservation.checkout,
      room_type_id: reservation.room_type_id || reservation.rate_plan_id,
      room_count: reservation.room_count || reservation.number_of_rooms || 1,
      guests_count: reservation.adult_count || reservation.number_of_guests || 2,
      total_amount: parseFloat(reservation.total?.amount || reservation.total_price || '0'),
      commission: reservation.commission?.amount ? parseFloat(reservation.commission.amount) : undefined,
      currency: reservation.total?.currency || reservation.currency || 'INR',
      special_requests: reservation.special_request || reservation.additional_info,
      payment_status: reservation.payment_info?.type === 'prepaid' ? 'paid' : 'pending',
      raw_payload: body,
    };
  }

  parseCancellationWebhook(body: Record<string, any>): InboundCancellationPayload {
    const reservation = body.reservation || body.booking || body;
    return {
      ota_booking_id: String(reservation.confirmation_number || reservation.itinerary_id || reservation.id),
      reason: reservation.cancel_reason || reservation.cancellation_reason,
      cancellation_fee: reservation.cancel_penalty?.amount ? parseFloat(reservation.cancel_penalty.amount) : undefined,
      raw_payload: body,
    };
  }

  parseModificationWebhook(body: Record<string, any>): InboundModificationPayload {
    const reservation = body.reservation || body.booking || body;
    return {
      ota_booking_id: String(reservation.confirmation_number || reservation.itinerary_id || reservation.id),
      changes: {
        check_in: reservation.check_in,
        check_out: reservation.check_out,
        room_type_id: reservation.room_type_id,
        guests_count: reservation.adult_count,
        total_amount: reservation.total?.amount ? parseFloat(reservation.total.amount) : undefined,
        special_requests: reservation.special_request,
      },
      raw_payload: body,
    };
  }

  // ── Outbound Sync ─────────────────────────────────────────────

  async pushAvailability(connection: ChannelConnection, payload: AvailabilityPayload[]): Promise<void> {
    this.requireCredentials(connection);
    console.log(`[Expedia] Would push ${payload.length} availability updates to property ${connection.property_id}`);
  }

  async pushRates(connection: ChannelConnection, payload: RatePayload[]): Promise<void> {
    this.requireCredentials(connection);
    console.log(`[Expedia] Would push ${payload.length} rate updates to property ${connection.property_id}`);
  }

  async pushRestrictions(connection: ChannelConnection, payload: RestrictionPayload[]): Promise<void> {
    this.requireCredentials(connection);
    console.log(`[Expedia] Would push ${payload.length} restriction updates to property ${connection.property_id}`);
  }

  async healthCheck(connection: ChannelConnection): Promise<{ healthy: boolean; latency_ms: number; error?: string }> {
    if (!this.hasCredentials(connection)) {
      return { healthy: false, latency_ms: 0, error: 'Not configured — Expedia EPS partner credentials required' };
    }
    return { healthy: connection.is_active, latency_ms: 0 };
  }
}
