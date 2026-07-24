import { db } from '@/lib/db/client';
import { generateCorrelationId } from './utils';
import { assertSafeOutboundUrl } from '@/lib/security/ssrf';

export type EndpointType = 'rest' | 'webhook' | 'oauth' | 'import' | 'export' | 'custom';
export type AuthType = 'api_key' | 'oauth2' | 'basic' | 'bearer' | 'custom' | 'none';
export type IntegrationStatus = 'success' | 'error' | 'timeout' | 'rate_limited';
export type HealthStatus = 'healthy' | 'degraded' | 'down' | 'unknown';

export async function createEndpoint(params: {
  hotelId: string; name: string; description?: string; type: EndpointType;
  provider?: string; baseUrl?: string; authType?: AuthType;
  authConfig?: Record<string, any>; rateLimit?: number;
  timeoutMs?: number; retryPolicy?: Record<string, any>;
  headers?: Record<string, any>; createdBy?: string;
}): Promise<any> {
  const result = await db.tenantQuery<any>(
    params.hotelId,
    `INSERT INTO integration_endpoints (hotel_id, name, description, type, provider, base_url, auth_type, auth_config, rate_limit, timeout_ms, retry_policy, headers, created_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9, $10, $11::jsonb, $12::jsonb, $13) RETURNING *`,
    [
      params.hotelId, params.name, params.description || null, params.type,
      params.provider || null, params.baseUrl || null, params.authType || 'api_key',
      JSON.stringify(params.authConfig || {}), params.rateLimit || 60,
      params.timeoutMs || 30000, JSON.stringify(params.retryPolicy || {}),
      JSON.stringify(params.headers || {}), params.createdBy || null,
    ]
  );
  return result.rows[0];
}

export async function getEndpoints(hotelId: string, type?: EndpointType): Promise<any[]> {
  if (type) {
    const res = await db.tenantQuery<any>(hotelId, 'SELECT * FROM integration_endpoints WHERE hotel_id = $1 AND type = $2 ORDER BY created_at DESC', [hotelId, type]);
    return res.rows;
  }
  const res = await db.tenantQuery<any>(hotelId, 'SELECT * FROM integration_endpoints ORDER BY created_at DESC');
  return res.rows;
}

export async function getEndpointById(hotelId: string, id: string): Promise<any | null> {
  const result = await db.tenantQuery<any>(hotelId, 'SELECT * FROM integration_endpoints WHERE id = $1', [id]);
  return result.rows[0] || null;
}

export async function updateEndpoint(hotelId: string, id: string, updates: any): Promise<void> {
  const sets: string[] = [];
  const params: any[] = [];
  let idx = 1;
  for (const [key, value] of Object.entries(updates)) {
    if (['id', 'hotel_id', 'created_at', 'created_by'].includes(key)) continue;
    sets.push(`${key} = $${idx++}`);
    params.push(typeof value === 'object' && value !== null ? JSON.stringify(value) : value);
  }
  params.push(id);
  await db.tenantQuery(hotelId, `UPDATE integration_endpoints SET ${sets.join(', ')}, updated_at = NOW() WHERE id = $${idx}`, params);
}

export async function deleteEndpoint(hotelId: string, id: string): Promise<void> {
  await db.tenantQuery(hotelId, 'DELETE FROM integration_endpoints WHERE id = $1', [id]);
}

// -- Execute --

export async function callEndpoint(params: {
  hotelId: string; endpointId: string;
  method?: string; path?: string; body?: any; headers?: Record<string, any>;
}): Promise<{ status: IntegrationStatus; responseStatus?: number; responseBody?: string; durationMs: number; logId: string }> {
  const { hotelId, endpointId, method = 'GET', path, body, headers } = params;
  const endpointRes = await db.tenantQuery<any>(hotelId, 'SELECT * FROM integration_endpoints WHERE id = $1', [endpointId]);
  const endpoint = endpointRes.rows[0];
  if (!endpoint) throw new Error('Endpoint not found');

  const url = `${endpoint.base_url || ''}${path || ''}`;

  // SSRF guard: reject internal/private/metadata destinations before fetch.
  await assertSafeOutboundUrl(url);

  const startTime = Date.now();
  let integrationStatus: IntegrationStatus = 'success';
  let responseStatus: number | undefined;
  let responseBody: string | undefined;
  let errorMessage: string | undefined;

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), endpoint.timeout_ms || 30000);

    const fetchHeaders: Record<string, string> = { ...(endpoint.headers || {}), ...(headers || {}) };
    if (endpoint.auth_type === 'bearer' && endpoint.auth_config?.token) {
      fetchHeaders['Authorization'] = `Bearer ${endpoint.auth_config.token}`;
    }
    if (endpoint.auth_type === 'basic' && endpoint.auth_config?.username) {
      fetchHeaders['Authorization'] = `Basic ${Buffer.from(`${endpoint.auth_config.username}:${endpoint.auth_config.password || ''}`).toString('base64')}`;
    }
    if (endpoint.auth_type === 'api_key' && endpoint.auth_config?.key) {
      fetchHeaders[endpoint.auth_config.header_name || 'X-API-Key'] = endpoint.auth_config.key;
    }

    const fetchBody = body ? (typeof body === 'string' ? body : JSON.stringify(body)) : undefined;
    if (fetchBody && !fetchHeaders['Content-Type']) fetchHeaders['Content-Type'] = 'application/json';

    const response = await fetch(url, {
      method,
      headers: fetchHeaders,
      body: fetchBody,
      signal: controller.signal,
    });

    clearTimeout(timeout);
    responseStatus = response.status;
    responseBody = await response.text().catch(() => undefined);
    if (!response.ok) integrationStatus = 'error';
  } catch (err: any) {
    if (err.name === 'AbortError') integrationStatus = 'timeout';
    else integrationStatus = 'error';
    errorMessage = err.message;
  }

  const durationMs = Date.now() - startTime;

  const log = await db.tenantQuery<any>(
    hotelId,
    `INSERT INTO integration_logs (endpoint_id, hotel_id, direction, request_method, request_url, request_body, response_status, response_body, status, error_message, duration_ms, correlation_id)
     VALUES ($1, $2, 'outbound', $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING id`,
    [
      endpointId, hotelId, method, url,
      body ? JSON.stringify(body) : null, responseStatus,
      responseBody || null, integrationStatus, errorMessage || null,
      durationMs, generateCorrelationId(),
    ]
  );

  return { status: integrationStatus, responseStatus, responseBody, durationMs, logId: log.rows[0].id };
}

export async function getIntegrationLogs(hotelId: string, endpointId?: string, limit = 100): Promise<any[]> {
  if (endpointId) {
    const res = await db.tenantQuery<any>(hotelId, 'SELECT * FROM integration_logs WHERE hotel_id = $1 AND endpoint_id = $2 ORDER BY created_at DESC LIMIT $3', [hotelId, endpointId, limit]);
    return res.rows;
  }
  const res = await db.tenantQuery<any>(hotelId, 'SELECT * FROM integration_logs WHERE hotel_id = $1 ORDER BY created_at DESC LIMIT $2', [hotelId, limit]);
  return res.rows;
}

// -- API Keys --

export async function createApiKey(params: {
  hotelId: string; name: string; permissions?: string[];
  scopes?: string[]; rateLimit?: number; expiresAt?: string; createdBy?: string;
}): Promise<{ id: string; key: string; keyPrefix: string }> {
  const prefix = `rad_${Math.random().toString(36).substring(2, 6)}`;
  const rawKey = `${prefix}_${generateCorrelationId()}_${Math.random().toString(36).substring(2, 10)}`;
  const keyHash = await hashApiKey(rawKey);

  const result = await db.tenantQuery<any>(
    params.hotelId,
    `INSERT INTO integration_api_keys (hotel_id, name, key_hash, key_prefix, permissions, scopes, rate_limit, expires_at, created_by)
     VALUES ($1, $2, $3, $4, $5::jsonb, $6::jsonb, $7, $8, $9) RETURNING id`,
    [
      params.hotelId, params.name, keyHash, prefix,
      JSON.stringify(params.permissions || ['read']),
      JSON.stringify(params.scopes || ['*']),
      params.rateLimit || null, params.expiresAt || null,
      params.createdBy || null,
    ]
  );

  return { id: result.rows[0].id, key: rawKey, keyPrefix: prefix };
}

export async function getApiKeys(hotelId: string): Promise<any[]> {
  const result = await db.tenantQuery<any>(hotelId, "SELECT id, name, key_prefix, permissions, scopes, rate_limit, expires_at, last_used_at, status, created_at FROM integration_api_keys WHERE hotel_id = $1 ORDER BY created_at DESC", [hotelId]);
  return result.rows;
}

export async function revokeApiKey(hotelId: string, id: string): Promise<void> {
  await db.tenantQuery(hotelId, "UPDATE integration_api_keys SET status = 'revoked', updated_at = NOW() WHERE id = $1", [id]);
}

async function hashApiKey(key: string): Promise<string> {
  const encoder = new TextEncoder();
  const data = encoder.encode(key);
  const hash = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(hash)).map(b => b.toString(16).padStart(2, '0')).join('');
}
