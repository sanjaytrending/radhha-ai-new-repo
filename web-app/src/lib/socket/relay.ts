/**
 * WebSocket Relay Helper.
 * Forwards backend/database events from Next.js serverless APIs to the standalone Socket.IO server.
 */

const SOCKET_SERVER_URL = process.env.RELAY_SOCKET_SERVER_URL || process.env.NEXT_PUBLIC_SOCKET_SERVER_URL || 'http://localhost:4000';
const RELAY_SECRET = process.env.RELAY_SECRET;
if (!RELAY_SECRET && process.env.NODE_ENV === 'production' && process.env.NEXT_PHASE !== 'phase-production-build' && process.env.SKIP_ENV_VALIDATION !== 'true') {
  throw new Error('Critical Security Failure: RELAY_SECRET environment variable is missing.');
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
  hotelId: string,  /*every time it need a unique primary key for the hotel manager dash board it didnt overlaped through more pages*/
  eventType: DashboardRelayEvent,
  payload: Record<string, any>
): Promise<boolean> {
  const url = `${SOCKET_SERVER_URL}/api/relay`;

  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${RELAY_SECRET}` // the  dashboard dont be  overlapped  whenever every new sign in is deployed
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
