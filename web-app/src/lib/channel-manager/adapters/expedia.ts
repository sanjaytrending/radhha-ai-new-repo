/**
 * JJ Nexus — Expedia Provider Adapter
 * Handles inbound webhook parsing and outbound sync for Expedia EPS (Rapid) API.
 * Hotels.com shares the Expedia infrastructure.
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

  private async apiPost(
    connection: ChannelConnection,
    path: string,
    body: Record<string, any>
  ): Promise<{ ok: boolean; status: number; data: any }> {
    const endpoint = connection.api_endpoint;
    if (!endpoint) throw new Error('Expedia api_endpoint is not configured');

    const logger = getChildLogger('channel-manager');
    const url = `${endpoint.replace(/\/$/, '')}/${path.replace(/^\//, '')}`;

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (connection.api_key) headers['Authorization'] = `Bearer ${connection.api_key}`;
    if (connection.api_secret) headers['X-API-Secret'] = connection.api_secret;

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
        logger.error({ status: response.status, url, body }, 'Expedia API error');
        return { ok: false, status: response.status, data };
      }
      logger.info({ url, status: response.status }, 'Expedia API call succeeded');
      return { ok: true, status: response.status, data };
    } catch (err: any) {
      logger.error({ err, url }, 'Expedia API request failed');
      throw err;
    }
  }

  private propertyPath(connection: ChannelConnection, resource: string): string {
    const propId = connection.property_id;
    if (!propId) throw new Error('Expedia property_id is not configured');
    return `/properties/${propId}/${resource}`;
  }

  async pushAvailability(connection: ChannelConnection, payload: AvailabilityPayload[]): Promise<void> {
    this.requireCredentials(connection);
    const body = {
      availability: payload.map((p) => ({
        room_type_id: p.ota_room_type_id,
        date: p.date,
        available_count: p.available_count,
      })),
    };
    const res = await this.apiPost(connection, this.propertyPath(connection, 'availability'), body);
    if (!res.ok) throw new Error(`Expedia availability push failed (${res.status})`);
  }

  async pushRates(connection: ChannelConnection, payload: RatePayload[]): Promise<void> {
    this.requireCredentials(connection);
    const body = {
      rates: payload.map((p) => ({
        room_type_id: p.ota_room_type_id,
        rate_plan_id: p.ota_rate_plan_id,
        date: p.date,
        rate: p.rate,
        currency: p.currency,
      })),
    };
    const res = await this.apiPost(connection, this.propertyPath(connection, 'rates'), body);
    if (!res.ok) throw new Error(`Expedia rates push failed (${res.status})`);
  }

  async pushRestrictions(connection: ChannelConnection, payload: RestrictionPayload[]): Promise<void> {
    this.requireCredentials(connection);
    const body = {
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
    const res = await this.apiPost(connection, this.propertyPath(connection, 'restrictions'), body);
    if (!res.ok) throw new Error(`Expedia restrictions push failed (${res.status})`);
  }

  async healthCheck(connection: ChannelConnection): Promise<{ healthy: boolean; latency_ms: number; error?: string }> {
    if (!this.hasCredentials(connection)) {
      return { healthy: false, latency_ms: 0, error: 'Not configured — Expedia EPS partner credentials required' };
    }
    const start = Date.now();
    try {
      const endpoint = connection.api_endpoint;
      if (!endpoint) {
        return { healthy: false, latency_ms: 0, error: 'api_endpoint not configured' };
      }
      const url = `${endpoint.replace(/\/$/, '')}/health`;
      const response = await fetch(url, {
        headers: { Authorization: `Bearer ${connection.api_key || ''}` },
      });
      const latency_ms = Date.now() - start;
      return { healthy: response.ok, latency_ms, error: response.ok ? undefined : `Health check returned ${response.status}` };
    } catch (err: any) {
      return { healthy: false, latency_ms: Date.now() - start, error: err.message };
    }
  }
}
