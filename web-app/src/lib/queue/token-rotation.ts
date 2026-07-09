import { db } from '@/lib/db/client';
import { decryptSecret, encryptSecret } from '@/lib/security/secrets';
import { getChildLogger } from '@/lib/logger';

const logger = getChildLogger('token-rotation');

export interface TokenExpiryWarning {
  account_id: string;
  phone_number: string;
  waba_id: string;
  days_until_expiry: number | null;
  status: 'active' | 'expired' | 'unknown';
}

export interface RotationResult {
  account_id: string;
  phone_number: string;
  success: boolean;
  error?: string;
}

export async function rotateWhatsAppTokens(): Promise<RotationResult[]> {
  const results: RotationResult[] = [];

  try {
    const accountsRes = await db.query(`
      SELECT id, hotel_id, phone_number_id, waba_id, phone_number, access_token
      FROM whatsapp_accounts
      WHERE is_active = TRUE
    `);

    for (const account of accountsRes.rows) {
      try {
        logger.info({ accountId: account.id, wabaId: account.waba_id }, 'Attempting token rotation');

        const decrypted = decryptSecret(account.access_token || '').decrypted;
        let newToken: string;

        const isDev = process.env.WHATSAPP_DEV_MODE === 'true';

        if (isDev || !account.waba_id) {
          // Simulate rotation in development
          newToken = `EAAG${Math.random().toString(36).substring(2, 34)}${Date.now().toString(36)}`;
          logger.info({ accountId: account.id }, 'Simulated token rotation (dev mode)');
        } else {
          // Real Meta API token refresh
          const url = `https://graph.facebook.com/v20.0/${account.waba_id}/access_tokens`;
          const response = await fetch(url, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${decrypted}`,
            },
            body: JSON.stringify({
              access_token: decrypted,
            }),
          });

          const data = await response.json();
          if (!response.ok) {
            throw new Error(data.error?.message || 'Meta token refresh failed');
          }

          newToken = data.access_token;
        }

        const encrypted = encryptSecret(newToken);

        // Update encrypted token in DB — need to set hotel context for RLS
        if (account.hotel_id) {
          await db.tenantQuery(
            account.hotel_id,
            `UPDATE whatsapp_accounts SET access_token = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2`,
            [encrypted, account.id]
          );
        } else {
          await db.query(
            `UPDATE whatsapp_accounts SET access_token = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2`,
            [encrypted, account.id]
          );
        }

        results.push({
          account_id: account.id,
          phone_number: account.phone_number,
          success: true,
        });

        logger.info({ accountId: account.id }, 'Token rotated successfully');
      } catch (err: any) {
        logger.error({ accountId: account.id, err }, 'Token rotation failed for account');
        results.push({
          account_id: account.id,
          phone_number: account.phone_number,
          success: false,
          error: err.message,
        });
      }
    }
  } catch (err: any) {
    logger.error({ err }, 'Token rotation batch failed');
    throw err;
  }

  return results;
}

export async function checkTokenExpiry(hotelId: string): Promise<TokenExpiryWarning[]> {
  // WhatsApp access tokens don't have a standard DB-stored expiry.
  // We check based on the token's age (created_at) as a heuristic.
  const query = `
    SELECT id, phone_number, waba_id, access_token, created_at
    FROM whatsapp_accounts
    WHERE hotel_id = $1 AND is_active = TRUE
  `;
  const result = await db.tenantQuery(hotelId, query, [hotelId]);
  const warnings: TokenExpiryWarning[] = [];

  const now = Date.now();
  for (const row of result.rows) {
    let status: TokenExpiryWarning['status'] = 'unknown';
    let daysUntilExpiry: number | null = null;

    if (row.created_at) {
      const createdAt = new Date(row.created_at).getTime();
      const tokenAgeDays = (now - createdAt) / (1000 * 60 * 60 * 24);

      // WhatsApp long-lived tokens typically expire in ~60 days.
      // This assumes a 60-day lifespan from creation.
      const maxTokenAgeDays = 60;
      const remaining = maxTokenAgeDays - tokenAgeDays;

      if (remaining <= 0) {
        status = 'expired';
        daysUntilExpiry = 0;
      } else if (remaining <= 7) {
        status = 'active';
        daysUntilExpiry = Math.ceil(remaining);
      } else {
        status = 'active';
        daysUntilExpiry = Math.ceil(remaining);
      }
    }

    warnings.push({
      account_id: row.id,
      phone_number: row.phone_number,
      waba_id: row.waba_id,
      days_until_expiry: daysUntilExpiry,
      status,
    });
  }

  return warnings;
}

export interface RotationScheduleConfig {
  intervalMs: number;
  intervalLabel: string;
  batchSize: number;
}

export function scheduleTokenRotation(): RotationScheduleConfig {
  // Default: attempt rotation every 12 hours, process all accounts
  return {
    intervalMs: 12 * 60 * 60 * 1000,
    intervalLabel: 'every 12 hours',
    batchSize: 50,
  };
}
