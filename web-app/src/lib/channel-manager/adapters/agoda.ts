/**
 * JJ Nexus — Agoda Provider Adapter
 * Handles inbound webhook parsing and outbound sync for Agoda YCS API.
 */

import { BaseAdapter } from './base-adapter';
import { getChildLogger } from '../../logger';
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

  private async apiPost(
    connection: ChannelConnection,
    path: string,
    body: Record<string, any>
  ): Promise<{ ok: boolean; status: number; data: any }> {
    const endpoint = connection.api_endpoint;
    if (!endpoint) throw new Error('Agoda api_endpoint is not configured');

    const logger = getChildLogger('channel-manager');
    const url = `${endpoint.replace(/\/$/, '')}/${path.replace(/^\//, '')}`;

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (connection.api_key) headers['X-API-Key'] = connection.api_key;

    try {
      const response = await fetch(url, {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
      });
      const data = response.headers.get('content-type')?.includes('json')
        ? await response.json()
        : await response.text();
      if (!response.ok) {
        logger.error({ status: response.status, url, body }, 'Agoda API error');
        return { ok: false, status: response.status, data };
      }
      logger.info({ url, status: response.status }, 'Agoda API call succeeded');
      return { ok: true, status: response.status, data };
    } catch (err: any) {
      logger.error({ err, url }, 'Agoda API request failed');
      throw err;
    }
  }

  async pushAvailability(connection: ChannelConnection, payload: AvailabilityPayload[]): Promise<void> {
    this.requireCredentials(connection);
    const body = {
      hotel_id: connection.property_id,
      rate_and_availability: payload.map((p) => ({
        room_type_id: p.ota_room_type_id,
        date: p.date,
        available_rooms: p.available_count,
      })),
    };
    const res = await this.apiPost(connection, '/rate-and-availability', body);
    if (!res.ok) throw new Error(`Agoda availability push failed (${res.status})`);
  }

  async pushRates(connection: ChannelConnection, payload: RatePayload[]): Promise<void> {
    this.requireCredentials(connection);
    const body = {
      hotel_id: connection.property_id,
      rate_and_availability: payload.map((p) => ({
        room_type_id: p.ota_room_type_id,
        rate_plan_id: p.ota_rate_plan_id,
        date: p.date,
        rate: p.rate,
        currency: p.currency,
      })),
    };
    const res = await this.apiPost(connection, '/rate-and-availability', body);
    if (!res.ok) throw new Error(`Agoda rates push failed (${res.status})`);
  }

  async pushRestrictions(connection: ChannelConnection, payload: RestrictionPayload[]): Promise<void> {
    this.requireCredentials(connection);
    const body = {
      hotel_id: connection.property_id,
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
    if (!res.ok) throw new Error(`Agoda restrictions push failed (${res.status})`);
  }

  async healthCheck(connection: ChannelConnection): Promise<{ healthy: boolean; latency_ms: number; error?: string }> {
    if (!this.hasCredentials(connection)) {
      return { healthy: false, latency_ms: 0, error: 'Not configured — Agoda YCS credentials required' };
    }
    const start = Date.now();
    try {
      const endpoint = connection.api_endpoint;
      if (!endpoint) {
        return { healthy: false, latency_ms: 0, error: 'api_endpoint not configured' };
      }
      const url = `${endpoint.replace(/\/$/, '')}/health`;
      const response = await fetch(url, {
        headers: { 'X-API-Key': connection.api_key || '' },
      });
      const latency_ms = Date.now() - start;
      return { healthy: response.ok, latency_ms, error: response.ok ? undefined : `Health check returned ${response.status}` };
    } catch (err: any) {
      return { healthy: false, latency_ms: Date.now() - start, error: err.message };
    }
  }
}
