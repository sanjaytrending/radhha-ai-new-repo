import crypto from 'crypto';
import { db } from '../db/client';

interface DeviceFingerprint {
  userAgent: string;
  acceptLanguage: string;
  acceptEncoding: string;
  screenResolution?: string;
  colorDepth?: string;
  timezone?: string;
  platform?: string;
  canvasFingerprint?: string;
  webglFingerprint?: string;
  fonts?: string[];
  touchSupport?: boolean;
  cookiesEnabled?: boolean;
}

export function computeFingerprint(components: DeviceFingerprint): string {
  const normalized = Object.entries(components)
    .filter(([_, v]) => v !== undefined && v !== null)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}=${Array.isArray(v) ? v.sort().join(',') : String(v)}`)
    .join('|');

  return crypto.createHash('sha256').update(normalized).digest('hex');
}

export function extractFingerprintFromHeaders(headers: Record<string, string>): DeviceFingerprint {
  return {
    userAgent: headers['user-agent'] || '',
    acceptLanguage: headers['accept-language'] || '',
    acceptEncoding: headers['accept-encoding'] || '',
    platform: headers['sec-ch-ua-platform'] || headers['device-memory'] || undefined,
  };
}

export async function registerDevice(
  userId: string,
  fingerprintHash: string,
  headers: Record<string, string>,
  ipAddress: string
): Promise<{ isNew: boolean; isTrusted: boolean }> {
  const existing = await db.query(
    `SELECT id, is_trusted FROM device_fingerprints 
     WHERE user_id = $1 AND fingerprint_hash = $2`,
    [userId, fingerprintHash]
  );

  if (existing.rowCount && existing.rowCount > 0) {
    const device = existing.rows[0];
    await db.query(
      `UPDATE device_fingerprints 
       SET last_seen_at = CURRENT_TIMESTAMP, is_current = TRUE 
       WHERE id = $1`,
      [device.id]
    );
    return { isNew: false, isTrusted: device.is_trusted };
  }

  const userAgent = headers['user-agent'] || 'Unknown';
  const deviceName = userAgent.includes('Mobile') ? 'Mobile Device' : userAgent.includes('Tablet') ? 'Tablet' : 'Desktop Browser';
  const deviceType = userAgent.includes('Mobile') ? 'mobile' : userAgent.includes('Tablet') ? 'tablet' : 'desktop';

  await db.query(
    `INSERT INTO device_fingerprints 
     (user_id, fingerprint_hash, device_name, device_type, user_agent, ip_address, is_trusted)
     VALUES ($1, $2, $3, $4, $5, $6, FALSE)`,
    [userId, fingerprintHash, deviceName, deviceType, userAgent, ipAddress]
  );

  return { isNew: true, isTrusted: false };
}

export async function trustDevice(userId: string, fingerprintHash: string): Promise<void> {
  await db.query(
    `UPDATE device_fingerprints SET is_trusted = TRUE 
     WHERE user_id = $1 AND fingerprint_hash = $2`,
    [userId, fingerprintHash]
  );
}

export async function revokeDevice(userId: string, fingerprintHash: string): Promise<void> {
  await db.query(
    `UPDATE device_fingerprints SET is_current = FALSE 
     WHERE user_id = $1 AND fingerprint_hash = $2`,
    [userId, fingerprintHash]
  );
}

export async function getUserDevices(userId: string): Promise<any[]> {
  const result = await db.query(
    `SELECT id, device_name, device_type, ip_address, is_trusted, is_current, 
            first_seen_at, last_seen_at
     FROM device_fingerprints 
     WHERE user_id = $1 
     ORDER BY last_seen_at DESC`,
    [userId]
  );
  return result.rows || [];
}

export interface LoginAnomalyResult {
  isAnomaly: boolean;
  reasons: string[];
  riskScore: number;
}

export async function detectLoginAnomaly(
  userId: string,
  fingerprintHash: string,
  ipAddress: string,
  userAgent: string
): Promise<LoginAnomalyResult> {
  const reasons: string[] = [];
  let riskScore = 0;

  const recentSessions = await db.query(
    `SELECT ip_address, device_fingerprint_hash, created_at 
     FROM user_sessions 
     WHERE user_id = $1 AND created_at > NOW() - INTERVAL '30 days'
     ORDER BY created_at DESC`,
    [userId]
  );

  const knownIps = new Set<string>();
  const knownDevices = new Set<string>();
  for (const session of recentSessions.rows) {
    if (session.ip_address) knownIps.add(session.ip_address);
    if (session.device_fingerprint_hash) knownDevices.add(session.device_fingerprint_hash);
  }

  if (knownIps.size > 0 && !knownIps.has(ipAddress)) {
    reasons.push('Login from unrecognized IP address');
    riskScore += 25;
  }

  if (knownDevices.size > 0 && !knownDevices.has(fingerprintHash)) {
    reasons.push('Login from unrecognized device');
    riskScore += 30;
  }

  const deviceResult = await db.query(
    `SELECT is_trusted FROM device_fingerprints 
     WHERE user_id = $1 AND fingerprint_hash = $2`,
    [userId, fingerprintHash]
  );

  if (deviceResult.rowCount && deviceResult.rowCount > 0) {
    if (!deviceResult.rows[0].is_trusted) {
      reasons.push('Login from untrusted device');
      riskScore += 15;
    }
  }

  if (userAgent && !userAgent.includes('Mozilla')) {
    reasons.push('Non-standard user agent');
    riskScore += 10;
  }

  if (riskScore >= 40) {
    reasons.push('High-risk login anomaly detected');
  }

  return {
    isAnomaly: riskScore >= 25,
    reasons,
    riskScore: Math.min(100, riskScore),
  };
}
