import { db } from '@/lib/db/client';
import { generateCorrelationId } from './utils';
import { relaySocketEvent } from '@/lib/socket/relay';
import { assertSafeOutboundUrl } from '@/lib/security/ssrf';

export type EventStatus = 'pending' | 'delivered' | 'failed' | 'expired' | 'replayed';

export async function publishEvent(params: {
  hotelId: string; eventType: string; source: string;
  payload: Record<string, any>; metadata?: Record<string, any>;
  correlationId?: string; causationId?: string; priority?: number;
}): Promise<string> {
  const event = await db.tenantQuery<any>(
    params.hotelId,
    `INSERT INTO event_bus_events (event_type, source, hotel_id, correlation_id, causation_id, payload, metadata, priority)
     VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7::jsonb, $8) RETURNING *`,
    [
      params.eventType, params.source, params.hotelId,
      params.correlationId || generateCorrelationId(),
      params.causationId || null,
      JSON.stringify(params.payload),
      JSON.stringify(params.metadata || {}),
      params.priority || 5,
    ]
  );
  const eventId = event.rows[0].id;

  // Fire-and-forget delivery to matching subscriptions
  deliverEvent(event.rows[0]).catch(console.error);

  return eventId;
}

async function deliverEvent(event: any): Promise<void> {
  try {
    const subscriptionsRes = await db.query<any>(
      `SELECT * FROM event_bus_subscriptions
       WHERE status = 'active' AND event_type = $1`,
      [event.event_type]
    );
    const subscriptions = subscriptionsRes.rows || [];

    for (const sub of subscriptions) {
      try {
        await deliverToSubscription(event, sub);
        await db.query(
          `UPDATE event_bus_subscriptions SET last_delivered_at = NOW(), delivery_count = delivery_count + 1
           WHERE id = $1`,
          [sub.id]
        );
        await relaySocketEvent(event.hotel_id, 'automation_event', {
          event_type: event.event_type,
          subscription_id: sub.id,
          status: 'delivered',
        });
      } catch (err: any) {
        await db.query(
          `UPDATE event_bus_subscriptions SET last_error = $1, failure_count = failure_count + 1 WHERE id = $2`,
          [err.message, sub.id]
        );
        await moveToDLQ(event, sub, err.message);
      }
    }

    await db.query("UPDATE event_bus_events SET status = 'delivered', delivered_at = NOW() WHERE id = $1", [event.id]);
  } catch (err: any) {
    await db.query("UPDATE event_bus_events SET status = 'failed', last_error = $1 WHERE id = $2", [err.message, event.id]);
  }
}

async function deliverToSubscription(event: any, subscription: any): Promise<void> {
  const destType = subscription.destination_type;
  const config = subscription.destination_config || {};

  switch (destType) {
    case 'webhook':
      if (config.url) {
        // SSRF guard: reject internal/private/metadata destinations before fetch.
        await assertSafeOutboundUrl(config.url);
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 30000);
        try {
          const response = await fetch(config.url, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-Event-Type': event.event_type,
              'X-Hotel-ID': event.hotel_id,
              'X-Signature': config.secret ? await generateSignature(event, config.secret) : '',
              ...(config.headers || {}),
            },
            body: JSON.stringify({
              event_type: event.event_type,
              event_id: event.id,
              hotel_id: event.hotel_id,
              correlation_id: event.correlation_id,
              payload: event.payload,
              metadata: event.metadata,
              created_at: event.created_at,
            }),
            signal: controller.signal,
          });
          if (!response.ok) throw new Error(`Webhook returned ${response.status}`);
        } finally {
          clearTimeout(timeout);
        }
      }
      break;
    case 'notification':
      // Forward to notification system
      break;
    case 'workflow':
      // Trigger workflow execution
      break;
    default:
      break;
  }
}

async function moveToDLQ(event: any, subscription: any, error: string): Promise<void> {
  await db.query(
    `INSERT INTO event_bus_dlq (event_id, subscription_id, event_type, hotel_id, payload, error_message, retry_count, max_retries)
     VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7, $8)`,
    [event.id, subscription.id, event.event_type, event.hotel_id,
     JSON.stringify(event.payload), error,
     (subscription.retry_policy?.max_retries || 3)]
  );
}

async function generateSignature(event: any, secret: string): Promise<string> {
  const data = `${event.event_type}.${event.id}.${JSON.stringify(event.payload)}`;
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, encoder.encode(data));
  return Array.from(new Uint8Array(sig)).map(b => b.toString(16).padStart(2, '0')).join('');
}

// -- Subscription Management --

export async function createSubscription(params: {
  hotelId: string; name: string; description?: string; eventType: string;
  eventPattern?: string; destinationType: string; destinationConfig: Record<string, any>;
  filters?: Record<string, any>; retryPolicy?: Record<string, any>;
  rateLimit?: number; createdBy?: string;
}): Promise<any> {
  const result = await db.tenantQuery<any>(
    params.hotelId,
    `INSERT INTO event_bus_subscriptions (hotel_id, name, description, event_type, event_pattern, destination_type, destination_config, filters, retry_policy, rate_limit, created_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb, $9::jsonb, $10, $11) RETURNING *`,
    [
      params.hotelId, params.name, params.description || null,
      params.eventType, params.eventPattern || null, params.destinationType,
      JSON.stringify(params.destinationConfig), JSON.stringify(params.filters || {}),
      JSON.stringify(params.retryPolicy || { max_retries: 3, backoff: 'exponential', initial_delay_ms: 1000 }),
      params.rateLimit || null, params.createdBy || null,
    ]
  );
  return result.rows[0];
}

export async function getSubscriptions(hotelId: string): Promise<any[]> {
  const result = await db.tenantQuery<any>(hotelId, 'SELECT * FROM event_bus_subscriptions ORDER BY created_at DESC');
  return result.rows;
}

export async function updateSubscription(hotelId: string, id: string, updates: any): Promise<void> {
  const sets: string[] = [];
  const params: any[] = [];
  let idx = 1;
  for (const [key, value] of Object.entries(updates)) {
    if (['id', 'hotel_id', 'created_at', 'created_by'].includes(key)) continue;
    sets.push(`${key} = $${idx++}`);
    params.push(value);
  }
  params.push(id);
  await db.tenantQuery(hotelId, `UPDATE event_bus_subscriptions SET ${sets.join(', ')}, updated_at = NOW() WHERE id = $${idx}`, params);
}

export async function getEvents(hotelId: string, opts?: { eventType?: string; limit?: number }): Promise<any[]> {
  const conditions = ['hotel_id = $1'];
  const params: any[] = [hotelId];
  let idx = 2;
  if (opts?.eventType) { conditions.push(`event_type = $${idx++}`); params.push(opts.eventType); }
  const result = await db.tenantQuery<any>(hotelId, `SELECT * FROM event_bus_events WHERE ${conditions.join(' AND ')} ORDER BY created_at DESC LIMIT $${idx}`, [...params, opts?.limit || 100]);
  return result.rows;
}

export async function getDLQItems(hotelId: string, limit = 50): Promise<any[]> {
  const result = await db.tenantQuery<any>(hotelId, 'SELECT * FROM event_bus_dlq WHERE status = $1 ORDER BY created_at DESC LIMIT $2', ['pending', limit]);
  return result.rows;
}

export async function retryDLQItem(hotelId: string, id: string): Promise<void> {
  const itemRes = await db.tenantQuery<any>(hotelId, 'SELECT * FROM event_bus_dlq WHERE id = $1', [id]);
  const item = itemRes.rows;
  if (!item[0]) return;
  await db.tenantQuery(hotelId, "UPDATE event_bus_dlq SET status = 'resolved', resolved_at = NOW() WHERE id = $1", [id]);
  if (item[0].event_id) {
    await db.query("UPDATE event_bus_events SET status = 'replayed' WHERE id = $1", [item[0].event_id]);
  }
}

export async function replayEvent(hotelId: string, eventId: string): Promise<string> {
  const eventRes = await db.tenantQuery<any>(hotelId, 'SELECT * FROM event_bus_events WHERE id = $1', [eventId]);
  const event = eventRes.rows;
  if (!event[0]) throw new Error('Event not found');
  const newId = await publishEvent({
    hotelId,
    eventType: event[0].event_type,
    source: 'replay',
    payload: event[0].payload,
    metadata: { ...event[0].metadata, original_event_id: eventId, replayed_at: new Date().toISOString() },
    correlationId: event[0].correlation_id,
  });
  await db.query("UPDATE event_bus_events SET status = 'replayed' WHERE id = $1", [eventId]);
  return newId;
}

export async function getDLQStats(hotelId: string): Promise<{ pending: number; resolved: number; dead: number }> {
  const [pending, resolved, dead] = await Promise.all([
    db.tenantQuery(hotelId, "SELECT COUNT(*) c FROM event_bus_dlq WHERE status='pending'"),
    db.tenantQuery(hotelId, "SELECT COUNT(*) c FROM event_bus_dlq WHERE status='resolved'"),
    db.tenantQuery(hotelId, "SELECT COUNT(*) c FROM event_bus_dlq WHERE status='dead'"),
  ]);
  return {
    pending: Number(pending.rows[0]?.c || 0),
    resolved: Number(resolved.rows[0]?.c || 0),
    dead: Number(dead.rows[0]?.c || 0),
  };
}
