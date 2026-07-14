import { db } from '../db/client';
import { logger } from '../logger';

export class ComplianceService {
  static async recordConsent(data: {
    hotel_id?: string;
    guest_id?: string;
    user_id?: string;
    consent_type: string;
    granted: boolean;
    ip_address?: string;
    user_agent?: string;
    consent_version?: string;
  }) {
    if (data.granted) {
      await db.query(
        `UPDATE consent_records SET granted = FALSE, revoked_at = CURRENT_TIMESTAMP
         WHERE hotel_id = $1 AND consent_type = $2 AND granted = TRUE`,
        [data.hotel_id || null, data.consent_type]
      );
    }

    const res = await db.query(
      `INSERT INTO consent_records (hotel_id, guest_id, user_id, consent_type, granted, ip_address, user_agent, consent_version)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING *`,
      [
        data.hotel_id || null, data.guest_id || null, data.user_id || null,
        data.consent_type, data.granted, data.ip_address || null,
        data.user_agent || null, data.consent_version || null,
      ]
    );
    return res.rows[0];
  }

  static async getConsent(hotelId: string, guestId?: string, userId?: string) {
    let query = 'SELECT * FROM consent_records WHERE hotel_id = $1';
    const params: any[] = [hotelId];

    if (guestId) {
      params.push(guestId);
      query += ` AND guest_id = $${params.length}`;
    }
    if (userId) {
      params.push(userId);
      query += ` AND user_id = $${params.length}`;
    }

    query += ' ORDER BY granted_at DESC';
    const res = await db.query(query, params);
    return res.rows;
  }

  static async getConsentSummary(hotelId: string) {
    const res = await db.query(
      `SELECT consent_type,
         COUNT(*) FILTER (WHERE granted = TRUE) as granted_count,
         COUNT(*) FILTER (WHERE granted = FALSE) as revoked_count,
         MAX(granted_at) as last_updated
       FROM consent_records
       WHERE hotel_id = $1
       GROUP BY consent_type`,
      [hotelId]
    );
    return res.rows;
  }

  static async createPrivacyRequest(data: {
    hotel_id?: string;
    agency_id?: string;
    guest_id?: string;
    user_id?: string;
    request_type: string;
    details?: string;
  }) {
    const res = await db.query(
      `INSERT INTO privacy_requests (hotel_id, agency_id, guest_id, user_id, request_type, details)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING *`,
      [
        data.hotel_id || null, data.agency_id || null,
        data.guest_id || null, data.user_id || null,
        data.request_type, data.details || null,
      ]
    );
    logger.info({ requestId: res.rows[0].id, type: data.request_type }, 'Privacy request created');
    return res.rows[0];
  }

  static async processPrivacyRequest(requestId: string) {
    const request = await db.query('SELECT * FROM privacy_requests WHERE id = $1', [requestId]);
    if (request.rows.length === 0) throw new Error('Request not found');
    const req = request.rows[0];

    if (req.request_type === 'erasure' && req.hotel_id && req.guest_id) {
      await db.query('DELETE FROM guests WHERE id = $1 AND hotel_id = $2', [req.guest_id, req.hotel_id]);
      await db.query('UPDATE conversations SET guest_id = NULL WHERE guest_id = $1', [req.guest_id]);
    }

    if (req.request_type === 'access' && req.hotel_id && req.guest_id) {
      const guestData = await db.query('SELECT * FROM guests WHERE id = $1', [req.guest_id]);
      const bookings = await db.query('SELECT * FROM bookings WHERE guest_id = $1 AND hotel_id = $2', [req.guest_id, req.hotel_id]);
      const conversations = await db.query('SELECT * FROM conversations WHERE guest_id = $1 AND hotel_id = $2', [req.guest_id, req.hotel_id]);

      await db.query(
        `UPDATE privacy_requests SET status = 'completed', response_data = $1, completed_at = CURRENT_TIMESTAMP WHERE id = $2`,
        [JSON.stringify({ guest: guestData.rows[0], bookings: bookings.rows, conversations: conversations.rows }), requestId]
      );
    }

    await db.query(
      `UPDATE privacy_requests SET status = 'completed', completed_at = CURRENT_TIMESTAMP WHERE id = $1 AND status = 'pending'`,
      [requestId]
    );

    return { status: 'completed' };
  }

  static async getPrivacyRequests(hotelId?: string, agencyId?: string, status?: string) {
    let query = 'SELECT * FROM privacy_requests WHERE 1=1';
    const params: any[] = [];

    if (hotelId) { params.push(hotelId); query += ` AND hotel_id = $${params.length}`; }
    if (agencyId) { params.push(agencyId); query += ` AND agency_id = $${params.length}`; }
    if (status) { params.push(status); query += ` AND status = $${params.length}`; }

    query += ' ORDER BY created_at DESC';
    const res = await db.query(query, params);
    return res.rows;
  }

  static async setRetentionPolicy(data: {
    hotel_id?: string;
    agency_id?: string;
    data_category: string;
    retention_days: number;
    action?: string;
  }) {
    const res = await db.query(
      `INSERT INTO data_retention_policies (hotel_id, agency_id, data_category, retention_days, action)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (hotel_id, data_category) DO UPDATE SET
         retention_days = $4, action = $5, updated_at = CURRENT_TIMESTAMP
       RETURNING *`,
      [data.hotel_id || null, data.agency_id || null, data.data_category, data.retention_days, data.action || 'delete']
    );
    return res.rows[0];
  }

  static async getRetentionPolicies(hotelId?: string, agencyId?: string) {
    let query = 'SELECT * FROM data_retention_policies WHERE is_active = TRUE';
    const params: any[] = [];

    if (hotelId) { params.push(hotelId); query += ` AND (hotel_id = $${params.length} OR hotel_id IS NULL)`; }
    if (agencyId) { params.push(agencyId); query += ` AND (agency_id = $${params.length} OR agency_id IS NULL)`; }

    const res = await db.query(query, params);
    return res.rows;
  }

  static async runRetentionJob() {
    const policies = await db.query(
      'SELECT * FROM data_retention_policies WHERE is_active = TRUE'
    );

    let deletedCount = 0;
    for (const policy of policies.rows) {
      const cutoffDate = new Date();
      cutoffDate.setDate(cutoffDate.getDate() - policy.retention_days);
      const cutoffStr = cutoffDate.toISOString();

      try {
        if (policy.action === 'delete') {
          if (policy.data_category === 'audit_logs') {
            const res = await db.query('DELETE FROM audit_logs WHERE hotel_id = $1 AND created_at < $2', [policy.hotel_id, cutoffStr]);
            deletedCount += res.rowCount || 0;
          } else if (policy.data_category === 'messages') {
            const res = await db.query(
              `DELETE FROM messages WHERE conversation_id IN (SELECT id FROM conversations WHERE hotel_id = $1) AND timestamp < $2`,
              [policy.hotel_id, cutoffStr]
            );
            deletedCount += res.rowCount || 0;
          } else if (policy.data_category === 'api_logs') {
            const res = await db.query('DELETE FROM api_audit_logs WHERE hotel_id = $1 AND created_at < $2', [policy.hotel_id, cutoffStr]);
            deletedCount += res.rowCount || 0;
          }
        }
      } catch (err) {
        logger.error({ policyId: policy.id, err }, 'Retention job error');
      }
    }

    logger.info({ deletedCount }, 'Retention job completed');
    return { deletedCount, policiesProcessed: policies.rows.length };
  }

  static async runComplianceAudit(hotelId?: string, agencyId?: string, framework = 'gdpr') {
    const findings: any[] = [];
    let score = 100;

    const consentSummary = hotelId ? await this.getConsentSummary(hotelId) : [];
    const hasConsent = consentSummary.length > 0;
    if (!hasConsent) {
      findings.push({ severity: 'high', area: 'consent', message: 'No consent records found' });
      score -= 20;
    }

    const retentionPolicies = await this.getRetentionPolicies(hotelId, agencyId);
    if (retentionPolicies.length === 0) {
      findings.push({ severity: 'medium', area: 'retention', message: 'No data retention policies configured' });
      score -= 10;
    }

    if (framework === 'gdpr') {
      const privacyRequests = await this.getPrivacyRequests(hotelId, agencyId);
      if (privacyRequests.length === 0) {
        findings.push({ severity: 'low', area: 'privacy', message: 'Consider establishing privacy request handling' });
        score -= 5;
      }
    }

    const res = await db.query(
      `INSERT INTO compliance_audits (hotel_id, agency_id, framework, audit_type, status, score, findings, completed_at)
       VALUES ($1, $2, $3, 'automated', 'completed', $4, $5, CURRENT_TIMESTAMP)
       RETURNING *`,
      [hotelId || null, agencyId || null, framework, Math.max(0, score), JSON.stringify(findings)]
    );

    return { audit: res.rows[0], findings, score: Math.max(0, score) };
  }
}
