/**
 * JJ Nexus — Generic HMAC Provider Adapter
 * Used for Indian OTAs (MakeMyTrip, Goibibo, Yatra, Trip.com) that use HMAC-SHA256 auth.
 * Each provider can subclass this for custom payload parsing.
 */

import { createHmac } from 'crypto';
import { BaseAdapter } from './base-adapter';
import { getChildLogger } from '../../logger';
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

  private async apiPost(
    connection: ChannelConnection,
    path: string,
    body: Record<string, any>
  ): Promise<{ ok: boolean; status: number; data: any }> {
    const endpoint = connection.api_endpoint;
    if (!endpoint) throw new Error(`${this.displayName} api_endpoint is not configured`);

    const logger = getChildLogger('channel-manager');
    const url = `${endpoint.replace(/\/$/, '')}/${path.replace(/^\//, '')}`;

    const rawBody = JSON.stringify(body);
    const secret = connection.api_secret || '';
    const signature = createHmac('sha256', secret).update(rawBody).digest('hex');

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'X-Signature': signature,
    };
    if (connection.api_key) headers['X-API-Key'] = connection.api_key;

    try {
      const response = await fetch(url, {
        method: 'POST',
        headers,
        body: rawBody,
      });
      const data = response.headers.get('content-type')?.includes('json')
        ? await response.json()
        : await response.text();
      if (!response.ok) {
        logger.error({ status: response.status, url }, `${this.displayName} API error`);
        return { ok: false, status: response.status, data };
      }
      logger.info({ url, status: response.status }, `${this.displayName} API call succeeded`);
      return { ok: true, status: response.status, data };
    } catch (err: any) {
      logger.error({ err, url }, `${this.displayName} API request failed`);
      throw err;
    }
  }

  async pushAvailability(connection: ChannelConnection, payload: AvailabilityPayload[]): Promise<void> {
    this.requireCredentials(connection);
    const body = {
      property_id: connection.property_id,
      availability: payload.map((p) => ({
        room_type_id: p.ota_room_type_id,
        date: p.date,
        available_count: p.available_count,
      })),
    };
    const res = await this.apiPost(connection, '/availability', body);
    if (!res.ok) throw new Error(`${this.displayName} availability push failed (${res.status})`);
  }

  async pushRates(connection: ChannelConnection, payload: RatePayload[]): Promise<void> {
    this.requireCredentials(connection);
    const body = {
      property_id: connection.property_id,
      rates: payload.map((p) => ({
        room_type_id: p.ota_room_type_id,
        rate_plan_id: p.ota_rate_plan_id,
        date: p.date,
        rate: p.rate,
        currency: p.currency,
      })),
    };
    const res = await this.apiPost(connection, '/rates', body);
    if (!res.ok) throw new Error(`${this.displayName} rates push failed (${res.status})`);
  }

  async pushRestrictions(connection: ChannelConnection, payload: RestrictionPayload[]): Promise<void> {
    this.requireCredentials(connection);
    const body = {
      property_id: connection.property_id,
      restrictions: payload.map((p) => ({
        room_type_id: p.ota_room_type_id,
        date: p.date,
        min_stay: p.min_stay,
        max_stay: p.max_stay,
        stop_sell: p.stop_sell,
        closed_to_arrival: p.closed_to_arrival,
        closed_to_departure: p.closed_to_departure,
      })),
    };
    const res = await this.apiPost(connection, '/restrictions', body);
    if (!res.ok) throw new Error(`${this.displayName} restrictions push failed (${res.status})`);
  }

  async healthCheck(connection: ChannelConnection): Promise<{ healthy: boolean; latency_ms: number; error?: string }> {
    if (!this.hasCredentials(connection)) {
      return { healthy: false, latency_ms: 0, error: `Not configured — ${this.displayName} partner credentials required` };
    }
    const start = Date.now();
    try {
      const endpoint = connection.api_endpoint;
      if (!endpoint) {
        return { healthy: false, latency_ms: 0, error: 'api_endpoint not configured' };
      }
      const url = `${endpoint.replace(/\/$/, '')}/health`;
      const signature = createHmac('sha256', connection.api_secret || '').update('').digest('hex');
      const response = await fetch(url, {
        headers: {
          'X-Signature': signature,
          'X-API-Key': connection.api_key || '',
        },
      });
      const latency_ms = Date.now() - start;
      return { healthy: response.ok, latency_ms, error: response.ok ? undefined : `Health check returned ${response.status}` };
    } catch (err: any) {
      return { healthy: false, latency_ms: Date.now() - start, error: err.message };
    }
  }
}
