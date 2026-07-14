import { db } from '../db/client';
import { logger } from '../logger';
import crypto from 'crypto';

export class ApiPlatformService {
  static async createClient(data: {
    hotel_id?: string;
    agency_id?: string;
    name: string;
    type: string;
    scopes?: string[];
    permissions?: string[];
    rate_limit?: number;
    rate_limit_interval?: string;
    redirect_uris?: string[];
    allowed_origins?: string[];
    webhook_url?: string;
    created_by?: string;
  }) {
    const clientId = `rad_${crypto.randomBytes(16).toString('hex')}`;
    const clientSecret = crypto.randomBytes(32).toString('hex');
    const clientSecretHash = crypto.createHash('sha256').update(clientSecret).digest('hex');

    const res = await db.query(
      `INSERT INTO api_clients (hotel_id, agency_id, name, client_id, client_secret_hash, type,
         scopes, permissions, rate_limit, rate_limit_interval, redirect_uris, allowed_origins, webhook_url, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
       RETURNING id, client_id, name, type, scopes, rate_limit, created_at`,
      [
        data.hotel_id || null,
        data.agency_id || null,
        data.name,
        clientId,
        clientSecretHash,
        data.type,
        JSON.stringify(data.scopes || ['read']),
        JSON.stringify(data.permissions || []),
        data.rate_limit || 100,
        data.rate_limit_interval || 'minute',
        JSON.stringify(data.redirect_uris || []),
        JSON.stringify(data.allowed_origins || []),
        data.webhook_url || null,
        data.created_by || null,
      ]
    );

    return { ...res.rows[0], client_secret: clientSecret };
  }

  static async validateClientCredentials(clientId: string, clientSecret: string) {
    const clientSecretHash = crypto.createHash('sha256').update(clientSecret).digest('hex');
    const res = await db.query(
      `SELECT * FROM api_clients
       WHERE client_id = $1 AND client_secret_hash = $2 AND is_active = TRUE
         AND (expires_at IS NULL OR expires_at > CURRENT_TIMESTAMP)
       LIMIT 1`,
      [clientId, clientSecretHash]
    );
    if (res.rows.length === 0) return null;

    await db.query('UPDATE api_clients SET last_used_at = CURRENT_TIMESTAMP WHERE id = $1', [res.rows[0].id]);
    return res.rows[0];
  }

  static async getClients(hotelId?: string, agencyId?: string) {
    if (hotelId) {
      const res = await db.query(
        `SELECT id, client_id, name, type, scopes, rate_limit, rate_limit_interval, is_active, last_used_at, created_at
         FROM api_clients WHERE hotel_id = $1 ORDER BY created_at DESC`,
        [hotelId]
      );
      return res.rows;
    }
    if (agencyId) {
      const res = await db.query(
        `SELECT id, client_id, name, type, scopes, rate_limit, rate_limit_interval, is_active, last_used_at, created_at
         FROM api_clients WHERE agency_id = $1 ORDER BY created_at DESC`,
        [agencyId]
      );
      return res.rows;
    }
    return [];
  }

  static async revokeClient(id: string) {
    await db.query('UPDATE api_clients SET is_active = FALSE WHERE id = $1', [id]);
  }

  static async logApiCall(data: {
    api_client_id?: string;
    hotel_id?: string;
    agency_id?: string;
    method: string;
    path: string;
    status_code: number;
    ip_address?: string;
    user_agent?: string;
    response_time_ms: number;
    is_rate_limited?: boolean;
  }) {
    await db.query(
      `INSERT INTO api_audit_logs (api_client_id, hotel_id, agency_id, method, path, status_code,
         ip_address, user_agent, response_time_ms, is_rate_limited)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
      [
        data.api_client_id || null, data.hotel_id || null, data.agency_id || null,
        data.method, data.path, data.status_code, data.ip_address || null,
        data.user_agent || null, data.response_time_ms, data.is_rate_limited || false,
      ]
    );
  }

  static async getApiUsage(hotelId?: string, agencyId?: string, period?: { start: string; end: string }) {
    let query = `SELECT
      COUNT(*) as total_calls,
      COUNT(*) FILTER (WHERE status_code >= 200 AND status_code < 300) as success_calls,
      COUNT(*) FILTER (WHERE status_code >= 400) as error_calls,
      COUNT(*) FILTER (WHERE is_rate_limited = TRUE) as rate_limited_calls,
      AVG(response_time_ms) as avg_response_time,
      DATE(created_at) as date
    FROM api_audit_logs WHERE 1=1`;
    const params: any[] = [];

    if (hotelId) {
      params.push(hotelId);
      query += ` AND hotel_id = $${params.length}`;
    }
    if (agencyId) {
      params.push(agencyId);
      query += ` AND agency_id = $${params.length}`;
    }
    if (period?.start) {
      params.push(period.start);
      query += ` AND created_at >= $${params.length}`;
    }
    if (period?.end) {
      params.push(period.end);
      query += ` AND created_at <= $${params.length}`;
    }

    query += ' GROUP BY DATE(created_at) ORDER BY date DESC LIMIT 30';
    const res = await db.query(query, params);
    return res.rows;
  }

  static async createWebhookEndpoint(data: {
    hotel_id?: string;
    agency_id?: string;
    url: string;
    events: string[];
    secret?: string;
    headers?: Record<string, string>;
    retry_count?: number;
    timeout_seconds?: number;
  }) {
    const secret = data.secret || crypto.randomBytes(24).toString('hex');
    const res = await db.query(
      `INSERT INTO webhook_endpoints (hotel_id, agency_id, url, events, secret, headers, retry_count, timeout_seconds)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING *`,
      [
        data.hotel_id || null, data.agency_id || null,
        data.url, JSON.stringify(data.events), secret,
        JSON.stringify(data.headers || {}),
        data.retry_count || 3, data.timeout_seconds || 30,
      ]
    );
    return { ...res.rows[0], secret };
  }

  static async getWebhookEndpoints(hotelId?: string, agencyId?: string) {
    if (hotelId) {
      const res = await db.query(
        'SELECT * FROM webhook_endpoints WHERE hotel_id = $1 ORDER BY created_at DESC',
        [hotelId]
      );
      return res.rows;
    }
    if (agencyId) {
      const res = await db.query(
        'SELECT * FROM webhook_endpoints WHERE agency_id = $1 ORDER BY created_at DESC',
        [agencyId]
      );
      return res.rows;
    }
    return [];
  }

  static async triggerWebhook(hotelId: string, event: string, payload: any) {
    const endpoints = await db.query(
      `SELECT * FROM webhook_endpoints
       WHERE hotel_id = $1 AND is_active = TRUE AND events ? $2`,
      [hotelId, event]
    );

    for (const endpoint of endpoints.rows) {
      await db.query(
        `INSERT INTO webhook_deliveries (endpoint_id, event, payload, status)
         VALUES ($1, $2, $3, 'pending')`,
        [endpoint.id, event, JSON.stringify(payload)]
      );
    }

    return { triggered: endpoints.rows.length };
  }

  static async getWebhookDeliveries(endpointId: string, limit = 20) {
    const res = await db.query(
      'SELECT * FROM webhook_deliveries WHERE endpoint_id = $1 ORDER BY created_at DESC LIMIT $2',
      [endpointId, limit]
    );
    return res.rows;
  }
}
