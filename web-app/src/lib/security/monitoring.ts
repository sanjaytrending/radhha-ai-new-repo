import { db } from '../db/client';
import { logSecurityEvent } from './audit';
import { relaySocketEvent } from '../socket/relay';

interface SecurityAlert {
  hotelId: string | null;
  alertType: string;
  severity: 'info' | 'low' | 'medium' | 'high' | 'critical';
  title: string;
  description: string;
  sourceIp?: string;
  affectedUserId?: string;
  affectedResource?: string;
  metadata?: Record<string, any>;
}

export async function createSecurityAlert(alert: SecurityAlert): Promise<string | null> {
  try {
    const result = await db.query(
      `INSERT INTO security_alerts 
       (hotel_id, alert_type, severity, title, description, source_ip, 
        affected_user_id, affected_resource, metadata)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       RETURNING id`,
      [
        alert.hotelId,
        alert.alertType,
        alert.severity,
        alert.title,
        alert.description,
        alert.sourceIp || null,
        alert.affectedUserId || null,
        alert.affectedResource || null,
        JSON.stringify(alert.metadata || {}),
      ]
    );

    if (result.rows.length > 0) {
      const alertId = result.rows[0].id;
      if (alert.hotelId) {
        relaySocketEvent(alert.hotelId, 'security_alert', {
          id: alertId,
          alert_type: alert.alertType,
          severity: alert.severity,
          title: alert.title,
          created_at: new Date().toISOString(),
        }).catch(() => {});
      }
      return alertId;
    }
  } catch (err) {
    console.error('[Security Monitoring] Failed to create alert:', err);
  }
  return null;
}

export async function getSecurityAlerts(
  hotelId: string | null,
  options: {
    limit?: number;
    offset?: number;
    severity?: string;
    alertType?: string;
    unresolved?: boolean;
  } = {}
): Promise<any[]> {
  const conditions: string[] = [];
  const params: any[] = [];
  let paramIdx = 1;

  if (hotelId) {
    conditions.push(`hotel_id = $${paramIdx++}`);
    params.push(hotelId);
  }

  if (options.severity) {
    conditions.push(`severity = $${paramIdx++}`);
    params.push(options.severity);
  }

  if (options.alertType) {
    conditions.push(`alert_type = $${paramIdx++}`);
    params.push(options.alertType);
  }

  if (options.unresolved) {
    conditions.push('is_resolved = FALSE');
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const limit = Math.min(options.limit || 50, 200);
  const offset = options.offset || 0;

  try {
    const result = await db.query(
      `SELECT id, hotel_id, alert_type, severity, title, description, source_ip,
              affected_user_id, affected_resource, is_acknowledged, is_resolved,
              created_at, updated_at
       FROM security_alerts
       ${whereClause}
       ORDER BY created_at DESC
       LIMIT $${paramIdx++} OFFSET $${paramIdx++}`,
      [...params, limit, offset]
    );
    return result.rows || [];
  } catch {
    return [];
  }
}

export async function acknowledgeAlert(alertId: string, userId: string): Promise<boolean> {
  try {
    await db.query(
      `UPDATE security_alerts 
       SET is_acknowledged = TRUE, acknowledged_by = $1, acknowledged_at = CURRENT_TIMESTAMP 
       WHERE id = $2`,
      [userId, alertId]
    );
    return true;
  } catch {
    return false;
  }
}

export async function resolveAlert(alertId: string, userId: string): Promise<boolean> {
  try {
    await db.query(
      `UPDATE security_alerts 
       SET is_resolved = TRUE, resolved_by = $1, resolved_at = CURRENT_TIMESTAMP 
       WHERE id = $2`,
      [userId, alertId]
    );
    return true;
  } catch {
    return false;
  }
}

export async function getFailedLoginAnalytics(
  hotelId: string | null,
  days: number = 7
): Promise<any> {
  const hotelCondition = hotelId ? 'AND hotel_id = $2' : '';
  const params: any[] = [days];
  if (hotelId) params.push(hotelId);

  try {
    const result = await db.query(
      `SELECT 
        COUNT(*) as total_failed,
        COUNT(DISTINCT ip_address) as unique_ips,
        COUNT(DISTINCT user_id) as unique_users,
        COUNT(*) FILTER (WHERE severity = 'critical') as critical_count,
        COUNT(*) FILTER (WHERE severity = 'high') as high_count,
        COUNT(*) FILTER (WHERE severity = 'medium') as medium_count,
        MAX(created_at) as last_attempt
       FROM security_events 
       WHERE event_type = 'failed_login' 
         AND created_at > NOW() - ($1 || ' days')::INTERVAL
         ${hotelCondition}`,
      params
    );
    return result.rows[0] || {};
  } catch {
    return {};
  }
}

export async function detectAttackPattern(hotelId: string | null): Promise<any[]> {
  const hotelCondition = hotelId ? 'AND hotel_id = $2' : '';
  const params: any[] = [hotelId || null];
  if (hotelId) params.push(hotelId);

  try {
    const result = await db.query(
      `SELECT 
        ip_address,
        COUNT(*) as request_count,
        COUNT(DISTINCT event_type) as unique_event_types,
        array_agg(DISTINCT event_type) as event_types,
        MAX(severity) as max_severity,
        MIN(created_at) as first_seen,
        MAX(created_at) as last_seen
       FROM security_events
       WHERE created_at > NOW() - INTERVAL '1 hour'
         AND ($1::UUID IS NULL OR hotel_id = $1)
       GROUP BY ip_address
       HAVING COUNT(*) > 20
       ORDER BY request_count DESC`,
      params
    );
    return result.rows || [];
  } catch {
    return [];
  }
}

export async function detectWebhookAttack(hotelId: string | null): Promise<void> {
  const hotelCondition = hotelId ? 'AND hotel_id = $2' : '';
  const params: any[] = [hotelId || null];
  if (hotelId) params.push(hotelId);

  try {
    const result = await db.query(
      `SELECT ip_address, COUNT(*) as failed_count
       FROM security_events
       WHERE event_type = 'invalid_webhook_signature'
         AND created_at > NOW() - INTERVAL '15 minutes'
         AND ($1::UUID IS NULL OR hotel_id = $1)
       GROUP BY ip_address
       HAVING COUNT(*) >= 5`,
      params
    );

    for (const row of result.rows) {
      await createSecurityAlert({
        hotelId,
        alertType: 'webhook_attack',
        severity: 'critical',
        title: 'Webhook Signature Attack Detected',
        description: `${row.failed_count} failed webhook signature verifications from IP ${row.ip_address} in 15 minutes`,
        sourceIp: row.ip_address,
        metadata: { failedCount: row.failed_count },
      });
    }
  } catch {
    // Non-critical
  }
}

export async function detectOtaAttack(hotelId: string | null): Promise<void> {
  try {
    const result = await db.query(
      `SELECT ip_address, COUNT(*) as request_count
       FROM security_events
       WHERE event_type = 'api_abuse_detected'
         AND details->>'resource' = 'channels'
         AND created_at > NOW() - INTERVAL '15 minutes'
       GROUP BY ip_address
       HAVING COUNT(*) >= 10
       ORDER BY request_count DESC`
    );

    for (const row of result.rows) {
      await createSecurityAlert({
        hotelId,
        alertType: 'ota_attack',
        severity: 'high',
        title: 'OTA Channel Abuse Detected',
        description: `${row.request_count} suspicious OTA requests from IP ${row.ip_address}`,
        sourceIp: row.ip_address,
        metadata: { requestCount: row.request_count },
      });
    }
  } catch {
    // Non-critical
  }
}

export async function detectAiAbuse(hotelId: string): Promise<void> {
  try {
    const result = await db.query(
      `SELECT user_id, COUNT(*) as request_count
       FROM ai_token_usage
       WHERE hotel_id = $1
         AND created_at > NOW() - INTERVAL '5 minutes'
       GROUP BY user_id
       HAVING COUNT(*) > 50`,
      [hotelId]
    );

    for (const row of result.rows) {
      await createSecurityAlert({
        hotelId,
        alertType: 'ai_abuse',
        severity: 'high',
        title: 'AI API Abuse Detected',
        description: `User ${row.user_id} made ${row.request_count} AI requests in 5 minutes`,
        affectedUserId: row.user_id,
        metadata: { requestCount: row.request_count },
      });
    }
  } catch {
    // Non-critical
  }
}

export async function getSecurityDashboardStats(hotelId: string | null): Promise<any> {
  const hotelCondition = hotelId ? 'AND hotel_id = $2' : '';
  const params: any[] = [hotelId || null];
  if (hotelId) params.push(hotelId);

  try {
    const [alertStats, eventStats, attackStats] = await Promise.all([
      db.query(
        `SELECT 
          COUNT(*) as total,
          COUNT(*) FILTER (WHERE is_resolved = FALSE) as unresolved,
          COUNT(*) FILTER (WHERE severity = 'critical' AND is_resolved = FALSE) as critical_unresolved,
          COUNT(*) FILTER (WHERE severity = 'high' AND is_resolved = FALSE) as high_unresolved
         FROM security_alerts
         WHERE ($1::UUID IS NULL OR hotel_id = $1)`,
        [hotelId || null]
      ),
      db.query(
        `SELECT 
          COUNT(*) as total_events,
          COUNT(*) FILTER (WHERE created_at > NOW() - INTERVAL '24 hours') as last_24h
         FROM security_events
         WHERE ($1::UUID IS NULL OR hotel_id = $1)`,
        [hotelId || null]
      ),
      db.query(
        `SELECT 
          ip_address, COUNT(*) as count, MAX(created_at) as last_attack
         FROM security_events
         WHERE created_at > NOW() - INTERVAL '24 hours'
           AND ($1::UUID IS NULL OR hotel_id = $1)
         GROUP BY ip_address
         ORDER BY count DESC
         LIMIT 10`,
        [hotelId || null]
      ),
    ]);

    return {
      alerts: alertStats.rows[0] || {},
      events: eventStats.rows[0] || {},
      topAttackers: attackStats.rows || [],
    };
  } catch {
    return { alerts: {}, events: {}, topAttackers: [] };
  }
}
