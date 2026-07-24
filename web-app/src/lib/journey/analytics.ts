import { db } from '@/lib/db/client';

/**
 * Journey dashboard analytics.
 *
 * These helpers back the four Journey API endpoints (/api/journey/stats,
 * /scheduled, /active, /analytics) and return the exact shapes consumed by
 * web-app/src/app/dashboard/journey/page.tsx so the dashboard renders without
 * any frontend changes.
 *
 * All queries are tenant-scoped (hotel_id) and reuse the existing db.tenantQuery
 * client — no new tables, no schema changes.
 */

export interface JourneyStats {
  active_journeys: number;
  completed_today: number;
  paused: number;
  failed_automations: number;
}

export interface ScheduledMessage {
  id: string;
  guest_name: string;
  guest_phone: string;
  stage: string;
  message_preview: string;
  scheduled_at: string | null;
  status: 'scheduled' | 'sent' | 'failed' | 'skipped';
}

export interface ActiveJourney {
  id: string;
  guest_name: string;
  guest_phone: string;
  current_stage: string;
  started_at: string;
  status: 'active' | 'paused' | 'completed';
  last_action?: string;
}

export interface StageCount {
  stage: string;
  count: number;
}

export interface AutomationItem {
  id: string;
  guest_name: string;
  automation_type: string;
  stage: string;
  trigger_at: string | null;
  status: string;
}

export interface FailedAutomation {
  id: string;
  guest_name: string;
  stage: string;
  error_message: string;
  failed_at: string | null;
  retry_count: number;
}

export interface DeliveredMessage {
  id: string;
  guest_name: string;
  stage: string;
  message: string;
  delivered_at: string;
  status: 'sent' | 'delivered' | 'read';
}

export interface ReadReceipt {
  id: string;
  guest_name: string;
  message_preview: string;
  read_at: string;
  stage: string;
}

export interface JourneyAnalytics {
  total_messages_sent: number;
  total_delivered: number;
  total_read: number;
  total_failed: number;
  avg_completion_time_hours: number;
  conversion_rate: number;
}

const ACTIVE_CONVERSATION_STATUSES = [
  'new', 'active', 'waiting_for_guest', 'waiting_for_staff', 'ai_handling', 'human_handling',
];

function mapScheduledStatus(status: string): ScheduledMessage['status'] {
  switch (status) {
    case 'active': return 'scheduled';
    case 'completed': return 'sent';
    case 'failed': return 'failed';
    case 'paused':
    case 'cancelled':
    case 'archived': return 'skipped';
    default: return 'scheduled';
  }
}

function mapActiveStatus(status: string): ActiveJourney['status'] {
  if (status === 'waiting_for_staff' || status === 'human_handling') return 'paused';
  if (status === 'resolved' || status === 'closed') return 'completed';
  return 'active';
}

export async function getJourneyStats(hotelId: string): Promise<JourneyStats> {
  const result = await db.tenantQuery<any>(hotelId, `
    SELECT
      COUNT(*) FILTER (WHERE c.status = ANY($2)) AS active_journeys,
      COUNT(*) FILTER (WHERE c.status IN ('resolved','closed') AND c.updated_at::date = CURRENT_DATE) AS completed_today,
      COUNT(*) FILTER (WHERE c.status IN ('waiting_for_staff','human_handling')) AS paused,
      (SELECT COUNT(*) FROM scheduled_jobs sj WHERE sj.hotel_id = $1 AND sj.status = 'failed') AS failed_automations
    FROM conversations c
    WHERE c.hotel_id = $1
  `, [hotelId, ACTIVE_CONVERSATION_STATUSES]);

  const row = result.rows[0] || {};
  return {
    active_journeys: parseInt(row.active_journeys ?? '0', 10),
    completed_today: parseInt(row.completed_today ?? '0', 10),
    paused: parseInt(row.paused ?? '0', 10),
    failed_automations: parseInt(row.failed_automations ?? '0', 10),
  };
}

export async function getScheduledMessages(hotelId: string): Promise<ScheduledMessage[]> {
  const result = await db.tenantQuery<any>(hotelId, `
    SELECT
      sj.id,
      COALESCE(g.name, sj.payload->>'guestName', 'Guest') AS guest_name,
      COALESCE(g.phone, sj.payload->>'guestPhone', '') AS guest_phone,
      COALESCE(sj.tags[1], sj.name, 'Scheduled') AS stage,
      COALESCE(sj.name, sj.description, '') AS message_preview,
      sj.next_run_at AS scheduled_at,
      sj.status
    FROM scheduled_jobs sj
    LEFT JOIN bookings b ON b.id = (sj.payload->>'bookingId')::uuid AND b.hotel_id = sj.hotel_id
    LEFT JOIN guests g ON g.id = b.guest_id AND g.hotel_id = sj.hotel_id
    WHERE sj.hotel_id = $1
      AND sj.status IN ('active','paused','completed','failed','cancelled','archived')
    ORDER BY sj.next_run_at ASC NULLS LAST
    LIMIT 100
  `, [hotelId]);

  return result.rows.map((r: any) => ({
    id: r.id,
    guest_name: r.guest_name,
    guest_phone: r.guest_phone,
    stage: r.stage,
    message_preview: r.message_preview,
    scheduled_at: r.scheduled_at,
    status: mapScheduledStatus(r.status),
  }));
}

export async function getActiveJourneys(hotelId: string): Promise<{
  journeys: ActiveJourney[];
  stage_counts: StageCount[];
  pending_automations: AutomationItem[];
  failed_automations: FailedAutomation[];
  delivered_messages: DeliveredMessage[];
  read_receipts: ReadReceipt[];
}> {
  const journeysRes = await db.tenantQuery<any>(hotelId, `
    SELECT
      c.id,
      COALESCE(g.name, 'Guest') AS guest_name,
      COALESCE(g.phone, '') AS guest_phone,
      COALESCE(
        CASE b.status
          WHEN 'pending' THEN 'Booking Confirmed'
          WHEN 'confirmed' THEN 'Pre-arrival'
          WHEN 'checked_in' THEN 'Check-in'
          ELSE NULL
        END, 'Guest Requests'
      ) AS current_stage,
      c.created_at AS started_at,
      c.status AS status
    FROM conversations c
    LEFT JOIN guests g ON g.id = c.guest_id AND g.hotel_id = c.hotel_id
    LEFT JOIN LATERAL (
      SELECT b.status FROM bookings b
      WHERE b.guest_id = c.guest_id AND b.hotel_id = c.hotel_id AND b.status <> 'cancelled'
      ORDER BY b.created_at DESC LIMIT 1
    ) b ON true
    WHERE c.hotel_id = $1
      AND c.status = ANY($2)
    ORDER BY c.updated_at DESC
    LIMIT 100
  `, [hotelId, ACTIVE_CONVERSATION_STATUSES]);

  const journeys: ActiveJourney[] = journeysRes.rows.map((r: any) => ({
    id: r.id,
    guest_name: r.guest_name,
    guest_phone: r.guest_phone,
    current_stage: r.current_stage,
    started_at: r.started_at,
    status: mapActiveStatus(r.status),
  }));

  const stageCounts = new Map<string, number>();
  for (const j of journeys) {
    stageCounts.set(j.current_stage, (stageCounts.get(j.current_stage) ?? 0) + 1);
  }
  const stage_counts: StageCount[] = Array.from(stageCounts.entries()).map(([stage, count]) => ({ stage, count }));

  const pendingRes = await db.tenantQuery<any>(hotelId, `
    SELECT
      sj.id,
      COALESCE(g.name, 'Guest') AS guest_name,
      sj.name AS automation_type,
      COALESCE(sj.tags[1], sj.name) AS stage,
      sj.next_run_at AS trigger_at,
      sj.status
    FROM scheduled_jobs sj
    LEFT JOIN bookings b ON b.id = (sj.payload->>'bookingId')::uuid AND b.hotel_id = sj.hotel_id
    LEFT JOIN guests g ON g.id = b.guest_id AND g.hotel_id = sj.hotel_id
    WHERE sj.hotel_id = $1 AND sj.status = 'active'
    ORDER BY sj.next_run_at ASC NULLS LAST
    LIMIT 50
  `, [hotelId]);
  const pending_automations: AutomationItem[] = pendingRes.rows.map((r: any) => ({
    id: r.id,
    guest_name: r.guest_name,
    automation_type: r.automation_type,
    stage: r.stage,
    trigger_at: r.trigger_at,
    status: r.status,
  }));

  const failedRes = await db.tenantQuery<any>(hotelId, `
    SELECT
      sje.id,
      COALESCE(g.name, 'Guest') AS guest_name,
      COALESCE(sj.tags[1], sj.name) AS stage,
      sje.error_message,
      sje.completed_at AS failed_at,
      sje.attempt AS retry_count
    FROM scheduled_job_executions sje
    JOIN scheduled_jobs sj ON sj.id = sje.job_id
    LEFT JOIN bookings b ON b.id = (sj.payload->>'bookingId')::uuid AND b.hotel_id = sj.hotel_id
    LEFT JOIN guests g ON g.id = b.guest_id AND g.hotel_id = sj.hotel_id
    WHERE sj.hotel_id = $1 AND sje.status = 'failed'
    ORDER BY sje.completed_at DESC NULLS LAST
    LIMIT 50
  `, [hotelId]);
  const failed_automations: FailedAutomation[] = failedRes.rows.map((r: any) => ({
    id: r.id,
    guest_name: r.guest_name,
    stage: r.stage,
    error_message: r.error_message || 'Unknown error',
    failed_at: r.failed_at,
    retry_count: parseInt(r.retry_count ?? '0', 10),
  }));

  const deliveredRes = await db.tenantQuery<any>(hotelId, `
    SELECT m.id, COALESCE(g.name, 'Guest') AS guest_name,
           COALESCE(m.meta->>'stage', 'Message') AS stage, m.message,
           m.timestamp AS delivered_at, m.delivery_status AS status
    FROM messages m
    JOIN conversations c ON c.id = m.conversation_id AND c.hotel_id = $1
    LEFT JOIN guests g ON g.id = c.guest_id AND g.hotel_id = $1
    WHERE m.sender_type = 'ai' AND m.delivery_status IN ('delivered','read')
    ORDER BY m.timestamp DESC
    LIMIT 50
  `, [hotelId]);
  const delivered_messages: DeliveredMessage[] = deliveredRes.rows.map((r: any) => ({
    id: r.id,
    guest_name: r.guest_name,
    stage: r.stage,
    message: r.message,
    delivered_at: r.delivered_at,
    status: r.status,
  }));

  const readRes = await db.tenantQuery<any>(hotelId, `
    SELECT m.id, COALESCE(g.name, 'Guest') AS guest_name,
           LEFT(m.message, 80) AS message_preview, m.timestamp AS read_at,
           COALESCE(m.meta->>'stage', 'Message') AS stage
    FROM messages m
    JOIN conversations c ON c.id = m.conversation_id AND c.hotel_id = $1
    LEFT JOIN guests g ON g.id = c.guest_id AND g.hotel_id = $1
    WHERE m.sender_type = 'ai' AND m.delivery_status = 'read'
    ORDER BY m.timestamp DESC
    LIMIT 50
  `, [hotelId]);
  const read_receipts: ReadReceipt[] = readRes.rows.map((r: any) => ({
    id: r.id,
    guest_name: r.guest_name,
    message_preview: r.message_preview,
    read_at: r.read_at,
    stage: r.stage,
  }));

  return { journeys, stage_counts, pending_automations, failed_automations, delivered_messages, read_receipts };
}

export async function getJourneyAnalytics(hotelId: string): Promise<JourneyAnalytics> {
  const result = await db.tenantQuery<any>(hotelId, `
    SELECT
      (SELECT COUNT(*) FROM messages m JOIN conversations c ON c.id = m.conversation_id AND c.hotel_id = $1 WHERE m.sender_type = 'ai') AS total_messages_sent,
      (SELECT COUNT(*) FROM messages m JOIN conversations c ON c.id = m.conversation_id AND c.hotel_id = $1 WHERE m.delivery_status IN ('delivered','read')) AS total_delivered,
      (SELECT COUNT(*) FROM messages m JOIN conversations c ON c.id = m.conversation_id AND c.hotel_id = $1 WHERE m.delivery_status = 'read') AS total_read,
      (SELECT COUNT(*) FROM messages m JOIN conversations c ON c.id = m.conversation_id AND c.hotel_id = $1 WHERE m.delivery_status = 'failed') AS total_failed,
      (SELECT COALESCE(AVG(EXTRACT(EPOCH FROM (c.updated_at - c.created_at)) / 3600.0), 0)
         FROM conversations c WHERE c.hotel_id = $1 AND c.status IN ('resolved','closed')) AS avg_completion_time_hours,
      (SELECT COUNT(*) FROM bookings b WHERE b.hotel_id = $1 AND b.status IN ('confirmed','checked_in','checked_out')) AS bookings_count,
      (SELECT COUNT(*) FROM conversations c WHERE c.hotel_id = $1) AS conversations_count
  `, [hotelId]);

  const row = result.rows[0] || {};
  const conversationsCount = parseInt(row.conversations_count ?? '0', 10);
  const bookingsCount = parseInt(row.bookings_count ?? '0', 10);
  const conversionRate = conversationsCount > 0 ? bookingsCount / conversationsCount : 0;

  return {
    total_messages_sent: parseInt(row.total_messages_sent ?? '0', 10),
    total_delivered: parseInt(row.total_delivered ?? '0', 10),
    total_read: parseInt(row.total_read ?? '0', 10),
    total_failed: parseInt(row.total_failed ?? '0', 10),
    avg_completion_time_hours: parseFloat(row.avg_completion_time_hours ?? '0'),
    conversion_rate: Math.round(conversionRate * 1000) / 1000,
  };
}
