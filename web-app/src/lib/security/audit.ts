import { relaySocketEvent } from '../socket/relay';

/**
 * Non-blocking operational audit log writer.
 */
export function writeAuditLog(
  userId: string | null,
  hotelId: string,
  action: string,
  entityType: string,
  entityId: string,
  requestId: string | null = null,
  ipAddress: string | null = null,
  userAgent: string | null = null,
  metadata: Record<string, any> = {}
): void {
  if (process.env.NEXT_RUNTIME === 'edge') {
    return;
  }
  const { db } = require('../db/client');
  const query = `
    INSERT INTO audit_logs (
      hotel_id, user_id, action, entity_type, entity_id, 
      request_id, ip_address, user_agent, metadata
    )
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
  `;
  const params = [
    hotelId,
    userId,
    action,
    entityType,
    entityId,
    requestId,
    ipAddress,
    userAgent,
    JSON.stringify(metadata)
  ];

  if (hotelId) {
    db.tenantQuery(hotelId, query, params).catch((err: any) => {
      console.error('[Audit Logger Error] Failed writing audit log:', err);
    });
  } else {
    db.query(query, params).catch((err: any) => {
      console.error('[Audit Logger Error] Failed writing audit log:', err);
    });
  }
}

/**
 * Non-blocking security incident event logger.
 * Triggers real-time alert dispatch to dashboards via Socket.IO.
 */
export function logSecurityEvent(
  hotelId: string | null,
  userId: string | null,
  eventType: 'failed_login' | 'suspicious_login' | 'csrf_violation' | 
             'invalid_webhook_signature' | 'permission_denial' | 
             'session_hijack_attempt' | 'rate_limit_violation' | 
             'api_abuse_detected' | 'excessive_file_uploads' |
             'session_created' | 'session_revoked' | 'impersonation_start' | 
             'impersonation_end' | 'token_refresh' | 'cookie_rejected' | 'jwt_invalid',
  severity: 'low' | 'medium' | 'high' | 'critical',
  ipAddress: string,
  details: Record<string, any> = {}
): void {
  if (process.env.NEXT_RUNTIME === 'edge') {
    console.warn(`[Edge Security Event]: ${eventType} from IP ${ipAddress}`);
    return;
  }
  const { db } = require('../db/client');
  const query = `
    INSERT INTO security_events (
      hotel_id, user_id, event_type, severity, ip_address, details
    )
    VALUES ($1, $2, $3, $4, $5, $6)
    RETURNING id, created_at
  `;
  const params = [
    hotelId,
    userId,
    eventType,
    severity,
    ipAddress,
    JSON.stringify(details)
  ];

  if (hotelId) {
    db.tenantQuery(hotelId, query, params).then((result: any) => {
      if (result.rows.length > 0) {
        const eventRecord = result.rows[0];
        // Relay real-time alert notification to dashboard users
        relaySocketEvent(hotelId, 'security_alert', {
          id: eventRecord.id,
          event_type: eventType,
          severity,
          ip_address: ipAddress,
          details,
          created_at: eventRecord.created_at
        }).catch((relayErr) => {
          console.error('[Security Event Relay Fail]:', relayErr);
        });
      }
    }).catch((err: any) => {
      console.error('[Security Events Error] Failed logging security event:', err);
    });
  } else {
    db.query(query, params).catch((err: any) => {
      console.error('[Security Events Error] Failed logging security event:', err);
    });
  }
}
