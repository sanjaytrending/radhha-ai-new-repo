import { db } from '../db/client';

export async function getMessageAnalytics(
  hotelId: string,
  dateFrom: string,
  dateTo: string
) {
  const sentRes = await db.tenantQuery(
    hotelId,
    `SELECT
       COUNT(*)::integer as total_sent,
       COUNT(*) FILTER (WHERE delivery_status = 'delivered')::integer as total_delivered,
       COUNT(*) FILTER (WHERE delivery_status = 'read')::integer as total_read,
       COUNT(*) FILTER (WHERE delivery_status = 'failed')::integer as total_failed
     FROM messages m
     JOIN conversations c ON m.conversation_id = c.id
     WHERE c.hotel_id = $1
       AND m.timestamp >= CAST($2 AS TIMESTAMP WITH TIME ZONE)
       AND m.timestamp <= CAST($3 AS TIMESTAMP WITH TIME ZONE)`,
    [hotelId, dateFrom, dateTo]
  );
  const counts = sentRes.rows[0];
  const totalSent = parseInt(counts.total_sent || '0', 10);
  const totalDelivered = parseInt(counts.total_delivered || '0', 10);
  const totalRead = parseInt(counts.total_read || '0', 10);
  const totalFailed = parseInt(counts.total_failed || '0', 10);

  const volumeByHourRes = await db.tenantQuery(
    hotelId,
    `SELECT
       EXTRACT(HOUR FROM m.timestamp)::integer as hour,
       COUNT(*)::integer as count
     FROM messages m
     JOIN conversations c ON m.conversation_id = c.id
     WHERE c.hotel_id = $1
       AND m.timestamp >= CAST($2 AS TIMESTAMP WITH TIME ZONE)
       AND m.timestamp <= CAST($3 AS TIMESTAMP WITH TIME ZONE)
     GROUP BY hour
     ORDER BY hour`,
    [hotelId, dateFrom, dateTo]
  );

  const volumeByPlatformRes = await db.tenantQuery(
    hotelId,
    `SELECT
       c.platform,
       COUNT(*)::integer as count
     FROM messages m
     JOIN conversations c ON m.conversation_id = c.id
     WHERE c.hotel_id = $1
       AND m.timestamp >= CAST($2 AS TIMESTAMP WITH TIME ZONE)
       AND m.timestamp <= CAST($3 AS TIMESTAMP WITH TIME ZONE)
     GROUP BY c.platform`,
    [hotelId, dateFrom, dateTo]
  );

  const aiHumanSplitRes = await db.tenantQuery(
    hotelId,
    `SELECT
       m.sender_type,
       COUNT(*)::integer as count
     FROM messages m
     JOIN conversations c ON m.conversation_id = c.id
     WHERE c.hotel_id = $1
       AND m.timestamp >= CAST($2 AS TIMESTAMP WITH TIME ZONE)
       AND m.timestamp <= CAST($3 AS TIMESTAMP WITH TIME ZONE)
     GROUP BY m.sender_type`,
    [hotelId, dateFrom, dateTo]
  );

  const aiResponseTimeRes = await db.tenantQuery(
    hotelId,
    `WITH ai_messages AS (
       SELECT m.id, m.timestamp,
         LAG(m.timestamp) OVER (PARTITION BY m.conversation_id ORDER BY m.timestamp) as prev_ts,
         LAG(m.sender_type) OVER (PARTITION BY m.conversation_id ORDER BY m.timestamp) as prev_sender
       FROM messages m
       JOIN conversations c ON m.conversation_id = c.id
       WHERE c.hotel_id = $1
         AND m.timestamp >= CAST($2 AS TIMESTAMP WITH TIME ZONE)
         AND m.timestamp <= CAST($3 AS TIMESTAMP WITH TIME ZONE)
     )
     SELECT COALESCE(AVG(EXTRACT(EPOCH FROM (m.timestamp - m.prev_ts))), 0)::double precision as avg_response_seconds
     FROM ai_messages m
     WHERE m.sender_type = 'ai' AND m.prev_sender = 'guest'`,
    [hotelId, dateFrom, dateTo]
  );

  const humanResponseTimeRes = await db.tenantQuery(
    hotelId,
    `WITH staff_messages AS (
       SELECT m.id, m.timestamp,
         LAG(m.timestamp) OVER (PARTITION BY m.conversation_id ORDER BY m.timestamp) as prev_ts,
         LAG(m.sender_type) OVER (PARTITION BY m.conversation_id ORDER BY m.timestamp) as prev_sender
       FROM messages m
       JOIN conversations c ON m.conversation_id = c.id
       WHERE c.hotel_id = $1
         AND m.timestamp >= CAST($2 AS TIMESTAMP WITH TIME ZONE)
         AND m.timestamp <= CAST($3 AS TIMESTAMP WITH TIME ZONE)
     )
     SELECT COALESCE(AVG(EXTRACT(EPOCH FROM (m.timestamp - m.prev_ts))), 0)::double precision as avg_response_seconds
     FROM staff_messages m
     WHERE m.sender_type = 'staff' AND m.prev_sender = 'guest'`,
    [hotelId, dateFrom, dateTo]
  );

  const aiSeconds = parseFloat(aiResponseTimeRes.rows[0]?.avg_response_seconds || '0');
  const humanSeconds = parseFloat(humanResponseTimeRes.rows[0]?.avg_response_seconds || '0');

  return {
    total_sent: totalSent,
    total_delivered: totalDelivered,
    total_read: totalRead,
    total_failed: totalFailed,
    read_rate: totalDelivered > 0 ? Math.round((totalRead / totalDelivered) * 10000) / 100 : 0,
    delivery_rate: totalSent > 0 ? Math.round(((totalDelivered + totalRead) / totalSent) * 10000) / 100 : 0,
    avg_ai_response_seconds: Math.round(aiSeconds * 100) / 100,
    avg_human_response_seconds: Math.round(humanSeconds * 100) / 100,
    volume_by_hour: volumeByHourRes.rows.map((r: any) => ({
      hour: r.hour,
      count: parseInt(r.count, 10),
    })),
    volume_by_platform: volumeByPlatformRes.rows.map((r: any) => ({
      platform: r.platform,
      count: parseInt(r.count, 10),
    })),
    ai_human_split: aiHumanSplitRes.rows.map((r: any) => ({
      sender_type: r.sender_type,
      count: parseInt(r.count, 10),
    })),
  };
}

export async function getConversationAnalytics(
  hotelId: string,
  dateFrom: string,
  dateTo: string
) {
  const summaryRes = await db.tenantQuery(
    hotelId,
    `SELECT
       COUNT(*)::integer as total_conversations,
       COUNT(*) FILTER (WHERE status IN ('new', 'active', 'ai_handling', 'human_handling', 'waiting_for_guest', 'waiting_for_staff'))::integer as active,
       COUNT(*) FILTER (WHERE status IN ('resolved', 'closed'))::integer as resolved,
       COUNT(*) FILTER (WHERE status = 'closed')::integer as closed,
       COUNT(*) FILTER (WHERE created_at >= CAST($2 AS TIMESTAMP WITH TIME ZONE) AND created_at <= CAST($3 AS TIMESTAMP WITH TIME ZONE))::integer as new_conversations
     FROM conversations
     WHERE hotel_id = $1
       AND (created_at >= CAST($2 AS TIMESTAMP WITH TIME ZONE) AND created_at <= CAST($3 AS TIMESTAMP WITH TIME ZONE)
        OR updated_at >= CAST($2 AS TIMESTAMP WITH TIME ZONE) AND updated_at <= CAST($3 AS TIMESTAMP WITH TIME ZONE))`,
    [hotelId, dateFrom, dateTo]
  );
  const summary = summaryRes.rows[0];

  const durationRes = await db.tenantQuery(
    hotelId,
    `SELECT
       COALESCE(AVG(EXTRACT(EPOCH FROM (updated_at - created_at))), 0)::double precision as avg_duration_seconds
     FROM conversations
     WHERE hotel_id = $1
       AND status IN ('resolved', 'closed')
       AND updated_at >= CAST($2 AS TIMESTAMP WITH TIME ZONE)
       AND updated_at <= CAST($3 AS TIMESTAMP WITH TIME ZONE)`,
    [hotelId, dateFrom, dateTo]
  );

  const resolutionRateRes = await db.tenantQuery(
    hotelId,
    `SELECT
       COUNT(*) FILTER (WHERE responder_mode = 'ai' AND status IN ('resolved', 'closed'))::integer as ai_resolved,
       COUNT(*) FILTER (WHERE responder_mode = 'human' AND status IN ('resolved', 'closed'))::integer as human_resolved,
       COUNT(*) FILTER (WHERE status IN ('resolved', 'closed'))::integer as total_resolved
     FROM conversations
     WHERE hotel_id = $1
       AND updated_at >= CAST($2 AS TIMESTAMP WITH TIME ZONE)
       AND updated_at <= CAST($3 AS TIMESTAMP WITH TIME ZONE)`,
    [hotelId, dateFrom, dateTo]
  );
  const resolution = resolutionRateRes.rows[0];
  const totalResolved = parseInt(resolution.total_resolved || '0', 10);
  const aiResolved = parseInt(resolution.ai_resolved || '0', 10);

  const aiTurnsRes = await db.tenantQuery(
    hotelId,
    `SELECT
       m.conversation_id,
       COUNT(*)::integer as ai_turns
     FROM messages m
     JOIN conversations c ON m.conversation_id = c.id
     WHERE c.hotel_id = $1
       AND m.sender_type = 'ai'
       AND m.timestamp >= CAST($2 AS TIMESTAMP WITH TIME ZONE)
       AND m.timestamp <= CAST($3 AS TIMESTAMP WITH TIME ZONE)
     GROUP BY m.conversation_id`,
    [hotelId, dateFrom, dateTo]
  );
  const aiTurnValues = aiTurnsRes.rows.map((r: any) => parseInt(r.ai_turns, 10));
  const avgAiTurns = aiTurnValues.length > 0
    ? Math.round((aiTurnValues.reduce((a: number, b: number) => a + b, 0) / aiTurnValues.length) * 100) / 100
    : 0;

  return {
    total_conversations: parseInt(summary.total_conversations || '0', 10),
    new_conversations: parseInt(summary.new_conversations || '0', 10),
    active: parseInt(summary.active || '0', 10),
    resolved: parseInt(summary.resolved || '0', 10),
    closed: parseInt(summary.closed || '0', 10),
    avg_conversation_duration_seconds: Math.round(parseFloat(durationRes.rows[0]?.avg_duration_seconds || '0') * 100) / 100,
    ai_resolution_rate: totalResolved > 0 ? Math.round((aiResolved / totalResolved) * 10000) / 100 : 0,
    escalation_rate: totalResolved > 0 ? Math.round(((totalResolved - aiResolved) / totalResolved) * 10000) / 100 : 0,
    avg_ai_turns_per_conversation: avgAiTurns,
  };
}

export async function trackAnalyticsEvent(
  hotelId: string,
  eventName: string,
  entityType: string,
  entityId: string,
  metadata: Record<string, any> = {}
) {
  const result = await db.tenantQuery(
    hotelId,
    `INSERT INTO analytics_events (hotel_id, event_name, entity_type, entity_id, metadata)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING id, timestamp`,
    [hotelId, eventName, entityType, entityId, JSON.stringify(metadata)]
  );
  return result.rows[0];
}
