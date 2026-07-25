/**
 * WebSocket Relay Helper.
 * Forwards backend/database events from Next.js serverless APIs to the standalone Socket.IO server.
 */

// WebSocket URL — falls back to localhost for local dev only
const SOCKET_SERVER_URL = process.env.RELAY_SOCKET_SERVER_URL
  || process.env.NEXT_PUBLIC_SOCKET_SERVER_URL
  || (process.env.NODE_ENV !== 'production' ? 'http://localhost:4000' : '');
const RELAY_SECRET = process.env.RELAY_SECRET;

// Warn (don't crash) when production env vars are missing — allows the app to boot
// and gracefully skip relay calls instead of taking down every API route.
if (process.env.NODE_ENV === 'production' && process.env.VERCEL === '1') {
  if (!SOCKET_SERVER_URL) {
    console.warn('[WS Relay] RELAY_SOCKET_SERVER_URL / NEXT_PUBLIC_SOCKET_SERVER_URL not configured — socket relay disabled.');
  }
  if (!RELAY_SECRET && process.env.NEXT_PHASE !== 'phase-production-build' && process.env.SKIP_ENV_VALIDATION !== 'true') {
    console.warn('[WS Relay] RELAY_SECRET not configured — socket relay disabled.');
  }
}


export type DashboardRelayEvent =
  | 'new_conversation'     /*it can be added as a new conversation and chat history has a data base of atleast 3 months  and delete the past reccord after every 3 months of previous history */
  | 'new_message'
  | 'escalation'
  | 'takeover'
  | 'booking_created'
  | 'booking_updated' // ai will message for 
  | 'room_blocked'
  | 'room_blocked_removed'
  | 'typing_indicator'
  | 'delivery_receipt'
  | 'security_alert'
  | 'pipeline'
  | 'channel_sync_completed'
  | 'channel_sync_failed'
  | 'automation_event';


/**
 * Triggers a secure POST relay to the WebSocket server.
 */
export async function relaySocketEvent(
  hotelId: string,
  eventType: DashboardRelayEvent,
  payload: Record<string, any>
): Promise<boolean> {
  // If socket URL is not configured at all, skip silently in production
  if (!SOCKET_SERVER_URL) {
    return false;
  }

  // If in production and socket URL points to localhost without explicitly enabling dev mode, avoid hanging connection
  const isProd = process.env.NODE_ENV === 'production' && process.env.VERCEL === '1';
  if (isProd && SOCKET_SERVER_URL.includes('localhost')) {
    console.warn('[WS Relay Warning] Skipping socket relay: SOCKET_SERVER_URL is set to localhost in production.');
    return false;
  }

  const url = `${SOCKET_SERVER_URL}/api/relay`;

  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 2500);

    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${RELAY_SECRET}`
      },
      body: JSON.stringify({
        hotel_id: hotelId,
        event_type: eventType,
        payload
      }),
      signal: controller.signal
    });

    clearTimeout(timeoutId);

    if (!res.ok) {
      const errText = await res.text();
      console.error(`[WS Relay Error] Server returned ${res.status}: ${errText}`);
      return false;
    }

    return true;
  } catch (err: any) {
    if (err?.name === 'AbortError') {
      console.error(`[WS Relay Exception] Request timed out after 2500ms to ${url}`);
    } else {
      console.error(`[WS Relay Exception] Failed to post event to ${url}:`, err);
    }
    return false;
  }
}
