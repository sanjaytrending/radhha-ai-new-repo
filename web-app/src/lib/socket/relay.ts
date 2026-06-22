/**
 * WebSocket Relay Helper.
 * Forwards backend/database events from Next.js serverless APIs to the standalone Socket.IO server.
 */

const SOCKET_SERVER_URL = process.env.NEXT_PUBLIC_SOCKET_SERVER_URL || 'http://localhost:4000';
const RELAY_SECRET = process.env.RELAY_SECRET;
if (!RELAY_SECRET) {
  throw new Error('Critical Security Failure: RELAY_SECRET environment variable is missing.');
}

export type DashboardRelayEvent = 
  | 'new_conversation'
  | 'new_message'
  | 'escalation'
  | 'takeover'
  | 'booking_created'
  | 'booking_updated'
  | 'room_blocked'
  | 'room_blocked_removed'
  | 'typing_indicator'
  | 'delivery_receipt'
  | 'security_alert';


/**
 * Triggers a secure POST relay to the WebSocket server.
 */
export async function relaySocketEvent(
  hotelId: string,
  eventType: DashboardRelayEvent,
  payload: Record<string, any>
): Promise<boolean> {
  const url = `${SOCKET_SERVER_URL}/api/relay`;
  
  try {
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
      })
    });

    if (!res.ok) {
      const errText = await res.text();
      console.error(`[WS Relay Error] Server returned ${res.status}: ${errText}`);
      return false;
    }

    return true;
  } catch (err) {
    console.error(`[WS Relay Exception] Failed to post event to ${url}:`, err);
    return false;
  }
}
