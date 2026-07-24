import { NextResponse } from 'next/server';
import { db } from '@/lib/db/client';
import { getAdapter } from '@/lib/channel-manager/adapters';
import { decryptCredentials } from '@/lib/channel-manager/utils';
import { isValidProvider } from '@/lib/channel-manager/providers';
import { processInboundWebhook } from '@/lib/channel-manager/engine';
import { getChildLogger } from '@/lib/logger';
import { writeAuditLog } from '@/lib/security/audit';
import crypto from 'crypto';
import type { ChannelProvider } from '@/lib/channel-manager/types';

const logger = getChildLogger('channel-webhook-route');

/**
 * POST: Unified OTA webhook receiver.
 * Uses ?provider=booking_com query param to identify the OTA.
 * Looks up connection, verifies webhook, parses payload, processes booking/cancellation/modification.
 */
export async function POST(req: Request) {
  const { searchParams } = new URL(req.url);
  const provider = searchParams.get('provider');

  if (!provider || !isValidProvider(provider)) {
    return NextResponse.json({ error: `Unsupported or missing provider: ${provider}` }, { status: 400 });
  }

  try {
    const rawBody = await req.text();

    const headers: Record<string, string> = {};
    req.headers.forEach((value, key) => {
      headers[key] = value;
    });

    // Resolve connection by provider and property ID
    let bodyJson: Record<string, any> = {};
    try {
      bodyJson = JSON.parse(rawBody);
    } catch {
      return NextResponse.json({ error: 'Invalid JSON payload' }, { status: 400 });
    }

    let propertyId = bodyJson.property_id || bodyJson.hotel_id || bodyJson.hotel_code || bodyJson.site_id || bodyJson.listing_id;
    if (!propertyId && bodyJson.reservation) {
      propertyId = bodyJson.reservation.property_id || bodyJson.reservation.hotel_id;
    }
    if (!propertyId && bodyJson.booking) {
      propertyId = bodyJson.booking.property_id || bodyJson.booking.hotel_id;
    }

    let hotelId = '00000000-0000-0000-0000-000000000000';
    let connection: any = null;

    if (propertyId) {
      const connRes = await db.query(
        'SELECT * FROM lookup_channel_connection($1, $2) LIMIT 1',
        [provider, String(propertyId)]
      );
      if (connRes.rows && connRes.rows.length > 0) {
        connection = connRes.rows[0];
        hotelId = connection.hotel_id;
      }
    }

    // Webhook replay protection
    let eventId = bodyJson.event_id || bodyJson.id || bodyJson.reservation?.id || headers['x-booking-event-id'] || headers['x-event-id'] || headers['x-request-id'] || '';
    if (!eventId) {
      eventId = crypto.createHash('sha256').update(rawBody).digest('hex');
    }

    const registerRes = await db.query(
      'SELECT register_webhook_event($1, $2) AS is_unique',
      [provider, eventId]
    );
    const isUnique = registerRes.rows[0]?.is_unique;

    if (!isUnique) {
      if (hotelId) {
        await db.tenantQuery(
          hotelId,
          `INSERT INTO channel_logs (hotel_id, provider, event_type, severity, message, request_data, ip_address)
           VALUES ($1, $2, 'error', 'critical', $3, $4, $5)`,
          [hotelId, provider, `Webhook replay attempt rejected! Event ID: ${eventId}`, JSON.stringify({ headers, eventId }), headers['x-forwarded-for'] || '127.0.0.1']
        );
      }
      return NextResponse.json({ error: 'Duplicate webhook delivery rejected (replay protection)' }, { status: 409 });
    }

    // If no connection found by property ID, try to resolve via booking ID
    if (!connection) {
      const adapter = getAdapter(provider as ChannelProvider);
      const eventType = adapter.getWebhookEventType(bodyJson);
      let otaBookingId = bodyJson.ota_booking_id || bodyJson.booking_id || bodyJson.reservation_id;

      if (!otaBookingId && (eventType === 'cancellation' || eventType === 'modification')) {
        try {
          const parsed = eventType === 'cancellation'
            ? adapter.parseCancellationWebhook(bodyJson)
            : adapter.parseModificationWebhook(bodyJson);
          otaBookingId = parsed.ota_booking_id;
        } catch {
          // suppress
        }
      }

      if (otaBookingId) {
        const bookingRes = await db.query(
          'SELECT hotel_id FROM lookup_channel_booking($1, $2) LIMIT 1',
          [provider, String(otaBookingId)]
        );
        if (bookingRes.rows && bookingRes.rows.length > 0) {
          hotelId = bookingRes.rows[0].hotel_id;
          const connRes = await db.query(
            'SELECT * FROM channel_connections WHERE hotel_id = $1 AND provider = $2 LIMIT 1',
            [hotelId, provider]
          );
          if (connRes.rows && connRes.rows.length > 0) {
            connection = connRes.rows[0];
          }
        }
      }
    }

    if (!connection) {
      logger.warn({ provider, propertyId }, 'No connection found for incoming webhook');
      return NextResponse.json({ success: true, message: 'Webhook received' });
    }

    // Verify webhook signature — REQUIRED. We never process an unauthenticated
    // booking/modify/cancel webhook, because that would let anyone forge
    // reservations against the hotel's availability.
    if (!connection.webhook_secret) {
      await db.tenantQuery(
        hotelId,
        `INSERT INTO channel_logs (hotel_id, provider, event_type, severity, message, request_data)
         VALUES ($1, $2, 'webhook_rejected', 'critical', 'Webhook secret not configured for connection', $3)`,
        [hotelId, provider, JSON.stringify({ headers, body: bodyJson })]
      );
      return NextResponse.json({ error: 'Webhook secret not configured; refusing unauthenticated webhook' }, { status: 401 });
    }

    {
      const adapter = getAdapter(provider as ChannelProvider);
      const signature = headers['x-booking-signature'] || headers['x-signature'] || headers['authorization'] || headers['x-hmac-signature'] || headers['x-webhook-signature'];

      if (!signature) {
        await db.tenantQuery(
          hotelId,
          `INSERT INTO channel_logs (hotel_id, provider, event_type, severity, message, request_data)
           VALUES ($1, $2, 'webhook_rejected', 'warn', 'Webhook signature header missing', $3)`,
          [hotelId, provider, JSON.stringify({ headers, body: bodyJson })]
        );
        return NextResponse.json({ error: 'Webhook signature header missing' }, { status: 401 });
      }

      const isValid = adapter.verifyWebhook(headers, rawBody, connection.webhook_secret);
      if (!isValid) {
        await db.tenantQuery(
          hotelId,
          `INSERT INTO channel_logs (hotel_id, provider, event_type, severity, message, request_data)
           VALUES ($1, $2, 'webhook_rejected', 'critical', 'Webhook signature verification failed', $3)`,
          [hotelId, provider, JSON.stringify({ headers, body: bodyJson })]
        );
        return NextResponse.json({ error: 'Webhook signature verification failed' }, { status: 401 });
      }

      await db.tenantQuery(
        hotelId,
        `INSERT INTO channel_logs (hotel_id, provider, event_type, severity, message, request_data)
         VALUES ($1, $2, 'webhook_verified', 'info', 'Webhook verified successfully', $3)`,
        [hotelId, provider, JSON.stringify({ eventId, propertyId })]
      );
    }

    // Dispatch to engine for processing
    const result = await processInboundWebhook(provider as ChannelProvider, headers, rawBody);

    if (result.success) {
      return NextResponse.json({
        success: true,
        event: result.event,
        bookingId: result.bookingId,
        message: result.reason || 'Processed successfully',
      });
    } else {
      return NextResponse.json({
        error: result.reason || 'Webhook processing failed',
        event: result.event,
      }, { status: result.reason?.includes('conflict') ? 409 : 400 });
    }
  } catch (error: any) {
    logger.error({ error: error.message, provider }, 'Unified webhook route error');
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}
