import { db } from '../db/client';

export type ConsentType = 'data_processing' | 'marketing' | 'whatsapp_communication' | 'data_sharing' | 'analytics' | 'third_party';

export interface ConsentRecord {
  id: string;
  hotelId: string;
  guestId: string | null;
  consentType: ConsentType;
  granted: boolean;
  consentVersion: string;
  grantedAt: string;
  revokedAt: string | null;
}

export async function recordConsent(
  hotelId: string,
  guestId: string | null,
  consentType: ConsentType,
  granted: boolean,
  ipAddress?: string,
  userAgent?: string,
  consentVersion: string = '1.0'
): Promise<void> {
  const existing = await db.tenantQuery(
    hotelId,
    `SELECT id FROM consent_records
     WHERE hotel_id = $1 AND guest_id IS NOT DISTINCT FROM $2 AND consent_type = $3 AND revoked_at IS NULL
     ORDER BY granted_at DESC LIMIT 1`,
    [hotelId, guestId, consentType]
  );

  if (existing.rows.length > 0) {
    await db.tenantQuery(
      hotelId,
      `UPDATE consent_records SET granted = $1, revoked_at = CASE WHEN $1 THEN NULL ELSE CURRENT_TIMESTAMP END, ip_address = COALESCE($2, ip_address), consent_version = $3 WHERE id = $4`,
      [granted, ipAddress, consentVersion, existing.rows[0].id]
    );
  } else {
    await db.tenantQuery(
      hotelId,
      `INSERT INTO consent_records (hotel_id, guest_id, consent_type, granted, ip_address, user_agent, consent_version)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [hotelId, guestId, consentType, granted, ipAddress, userAgent, consentVersion]
    );
  }
}

export async function getGuestConsents(
  hotelId: string,
  guestId: string
): Promise<ConsentRecord[]> {
  const res = await db.tenantQuery(
    hotelId,
    `SELECT id, hotel_id, guest_id, consent_type, granted, consent_version, granted_at, revoked_at
     FROM consent_records
     WHERE hotel_id = $1 AND guest_id = $2
     ORDER BY granted_at DESC`,
    [hotelId, guestId]
  );
  return res.rows.map((r: any) => ({
    id: r.id,
    hotelId: r.hotel_id,
    guestId: r.guest_id,
    consentType: r.consent_type,
    granted: r.granted,
    consentVersion: r.consent_version,
    grantedAt: r.granted_at,
    revokedAt: r.revoked_at,
  }));
}

export async function checkGuestConsent(
  hotelId: string,
  guestId: string | null,
  consentType: ConsentType
): Promise<boolean> {
  if (!guestId) return false;
  const res = await db.tenantQuery(
    hotelId,
    `SELECT granted FROM consent_records
     WHERE hotel_id = $1 AND guest_id = $2 AND consent_type = $3 AND revoked_at IS NULL
     ORDER BY granted_at DESC LIMIT 1`,
    [hotelId, guestId, consentType]
  );
  return res.rows.length > 0 ? res.rows[0].granted : false;
}

export async function revokeAllGuestConsents(
  hotelId: string,
  guestId: string
): Promise<void> {
  await db.tenantQuery(
    hotelId,
    `UPDATE consent_records SET granted = FALSE, revoked_at = CURRENT_TIMESTAMP
     WHERE hotel_id = $1 AND guest_id = $2 AND revoked_at IS NULL`,
    [hotelId, guestId]
  );
}
