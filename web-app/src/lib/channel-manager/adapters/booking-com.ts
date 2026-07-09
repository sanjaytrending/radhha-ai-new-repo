/**
 * Radha AI — Booking.com Provider Adapter
 * Handles inbound webhook parsing and outbound sync for Booking.com Connectivity API.
 */

import { createHmac } from 'crypto';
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

  private async apiPost(
    connection: ChannelConnection,
    path: string,
    body: Record<string, any>
  ): Promise<{ ok: boolean; status: number; data: any }> {
    const endpoint = connection.api_endpoint;
    if (!endpoint) throw new Error('Booking.com api_endpoint is not configured');

    const logger = getChildLogger('channel-manager');
    const url = `${endpoint.replace(/\/$/, '')}/${path.replace(/^\//, '')}`;

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (connection.api_key) headers['X-API-Key'] = connection.api_key;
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
        logger.error({ status: response.status, url, body }, 'Booking.com API error');
        return { ok: false, status: response.status, data };
      }
      logger.info({ url, status: response.status }, 'Booking.com API call succeeded');
      return { ok: true, status: response.status, data };
    } catch (err: any) {
      logger.error({ err, url }, 'Booking.com API request failed');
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
    if (!res.ok) throw new Error(`Booking.com availability push failed (${res.status})`);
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
    if (!res.ok) throw new Error(`Booking.com rates push failed (${res.status})`);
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
    if (!res.ok) throw new Error(`Booking.com restrictions push failed (${res.status})`);
  }

  async healthCheck(connection: ChannelConnection): Promise<{ healthy: boolean; latency_ms: number; error?: string }> {
    if (!this.hasCredentials(connection)) {
      return { healthy: false, latency_ms: 0, error: 'Not configured — Booking.com partner credentials required' };
    }
    const start = Date.now();
    try {
      const endpoint = connection.api_endpoint;
      if (!endpoint) {
        return { healthy: false, latency_ms: 0, error: 'api_endpoint not configured' };
      }
      const url = `${endpoint.replace(/\/$/, '')}/ping`;
      const response = await fetch(url, {
        headers: {
          'X-API-Key': connection.api_key || '',
          'X-API-Secret': connection.api_secret || '',
        },
      });
      const latency_ms = Date.now() - start;
      return { healthy: response.ok, latency_ms, error: response.ok ? undefined : `Health check returned ${response.status}` };
    } catch (err: any) {
      return { healthy: false, latency_ms: Date.now() - start, error: err.message };
    }
  }
}
