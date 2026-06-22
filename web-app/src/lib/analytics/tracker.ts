import { db } from '@/lib/db/client';

/**
 * Decoupled Analytics Event Tracker.
 * Logs operation milestones into the transaction stream `analytics_events`
 * without blocking active business request logic.
 */
export async function trackEvent(
  hotelId: string,
  eventName: string,
  entityType: string | null = null,
  entityId: string | null = null,
  metadata: Record<string, any> = {}
): Promise<boolean> {
  try {
    const query = `
      INSERT INTO analytics_events (hotel_id, event_name, entity_type, entity_id, metadata)
      VALUES ($1, $2, $3, $4, $5)
      RETURNING id
    `;
    await db.query(query, [
      hotelId,
      eventName,
      entityType,
      entityId,
      JSON.stringify(metadata),
    ]);
    return true;
  } catch (err) {
    console.error(`[Analytics Tracker Error] Failed to log event "${eventName}":`, err);
    return false;
  }
}
