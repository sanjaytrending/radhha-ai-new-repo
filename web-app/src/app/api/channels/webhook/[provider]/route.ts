import { NextResponse } from 'next/server';
import { processInboundWebhook } from '@/lib/channel-manager/engine';
import { isValidProvider } from '@/lib/channel-manager/providers';
import type { ChannelProvider } from '@/lib/channel-manager/types';
import { db } from '@/lib/db/client';
import { writeAuditLog } from '@/lib/security/audit';
import crypto from 'crypto';

/**
 * POST: Handles incoming webhooks from external OTAs.
 * Dispatches to the channel engine for signature verification and processing.
 */
export async function POST(
  req: Request,
  { params }: { params: Promise<{ provider: string }> }
) {
  const { provider } = await params;

  if (!provider || !isValidProvider(provider)) {
    return NextResponse.json({ error: `Unsupported provider: ${provider}` }, { status: 400 });
  }

  try {
    const rawBody = await req.text();
    
    // Convert Headers to standard key-value map
    const headers: Record<string, string> = {};
    req.headers.forEach((value, key) => {
      headers[key] = value;
    });

    // 1. Webhook Replay Protection
    let eventId = '';
    let propertyId = '';
    try {
      const bodyJson = JSON.parse(rawBody);
      eventId = bodyJson.event_id || bodyJson.id || bodyJson.reservation?.id || '';
      propertyId = bodyJson.property_id || bodyJson.hotel_id || bodyJson.hotel_code || '';
    } catch (e) {}

    if (!eventId) {
      eventId = headers['x-booking-event-id'] || headers['x-event-id'] || headers['x-request-id'] || '';
    }

    if (!eventId) {
      eventId = crypto.createHash('sha256').update(rawBody).digest('hex');
    }

    // Resolve hotel_id anonymously using lookup helper
    let hotelId = '00000000-0000-0000-0000-000000000000'; // Default system fallback UUID
    if (propertyId) {
      const connCheck = await db.query(
        'SELECT hotel_id FROM lookup_channel_connection($1, $2) LIMIT 1',
        [provider, String(propertyId)]
      );
      if (connCheck.rows && connCheck.rows.length > 0) {
        hotelId = connCheck.rows[0].hotel_id;
      }
    }

    // Call plpgsql function register_webhook_event (SECURITY DEFINER)
    const registerRes = await db.query(
      'SELECT register_webhook_event($1, $2) AS is_unique',
      [provider, eventId]
    );
    const isUnique = registerRes.rows[0]?.is_unique;

    if (!isUnique) {
      const ipAddress = headers['x-forwarded-for'] || '127.0.0.1';
      
      // Log to channel_logs with event_type = 'error' and message identifying replay
      await db.tenantQuery(
        hotelId,
        `INSERT INTO channel_logs (hotel_id, provider, event_type, severity, message, request_data, ip_address)
         VALUES ($1, $2, 'error', 'critical', $3, $4, $5)`,
        [
          hotelId,
          provider,
          `Webhook replay attempt rejected! Event ID: ${eventId}`,
          JSON.stringify({ headers, eventId }),
          ipAddress
        ]
      );

      // Write Audit Log
      writeAuditLog(
        null,
        hotelId,
        'webhook_replay_rejected',
        'channel_webhook_events',
        eventId,
        null,
        ipAddress,
        null,
        { provider, eventId }
      );

      return NextResponse.json({ error: 'Duplicate webhook delivery rejected (replay protection)' }, { status: 409 });
    }

    // 2. Dispatch to the engine
    const result = await processInboundWebhook(provider as ChannelProvider, headers, rawBody);

    if (result.success) {
      return NextResponse.json({ 
        success: true, 
        event: result.event, 
        bookingId: result.bookingId,
        message: result.reason || 'Processed successfully'
      });
    } else {
      return NextResponse.json({ 
        error: result.reason || 'Webhook processing failed',
        event: result.event 
      }, { status: result.reason?.includes('conflict') ? 409 : 400 });
    }

  } catch (error: any) {
    console.error(`[Webhook Route Error] Failed processing for ${provider}:`, error);
    
    const isVerificationError = error.message?.includes('signature') || error.name === 'WebhookVerificationError';
    return NextResponse.json(
      { error: error.message || 'Internal Server Error' }, 
      { status: isVerificationError ? 401 : 500 }
    );
  }
}
