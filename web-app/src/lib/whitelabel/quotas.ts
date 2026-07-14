import { db } from '../db/client';

export interface TenantQuota {
  hotelId: string;
  aiTokensMonthlyLimit: number;
  aiTokensMonthlyUsed: number;
  storageBytesLimit: number;
  storageBytesUsed: number;
  apiRequestsDailyLimit: number;
  apiRequestsDailyUsed: number;
  whatsappMessagesMonthlyLimit: number;
  whatsappMessagesMonthlyUsed: number;
  maxConcurrentConnections: number;
}

export type QuotaType = 'ai_tokens' | 'storage' | 'api_requests' | 'whatsapp';

async function ensureQuotaRecord(hotelId: string): Promise<void> {
  await db.query(
    `INSERT INTO tenant_quotas (hotel_id)
     VALUES ($1)
     ON CONFLICT (hotel_id) DO NOTHING`,
    [hotelId]
  );
}

export async function getTenantQuota(hotelId: string): Promise<TenantQuota> {
  await ensureQuotaRecord(hotelId);
  const res = await db.tenantQuery(
    hotelId,
    `SELECT * FROM tenant_quotas WHERE hotel_id = $1`,
    [hotelId]
  );
  if (res.rows.length === 0) {
    return {
      hotelId,
      aiTokensMonthlyLimit: 10000000,
      aiTokensMonthlyUsed: 0,
      storageBytesLimit: 524288000,
      storageBytesUsed: 0,
      apiRequestsDailyLimit: 10000,
      apiRequestsDailyUsed: 0,
      whatsappMessagesMonthlyLimit: 50000,
      whatsappMessagesMonthlyUsed: 0,
      maxConcurrentConnections: 50,
    };
  }
  const q = res.rows[0];
  return {
    hotelId: q.hotel_id,
    aiTokensMonthlyLimit: parseInt(q.ai_tokens_monthly_limit, 10),
    aiTokensMonthlyUsed: parseInt(q.ai_tokens_monthly_used, 10),
    storageBytesLimit: parseInt(q.storage_bytes_limit, 10),
    storageBytesUsed: parseInt(q.storage_bytes_used, 10),
    apiRequestsDailyLimit: parseInt(q.api_requests_daily_limit, 10),
    apiRequestsDailyUsed: parseInt(q.api_requests_daily_used, 10),
    whatsappMessagesMonthlyLimit: parseInt(q.whatsapp_messages_monthly_limit, 10),
    whatsappMessagesMonthlyUsed: parseInt(q.whatsapp_messages_monthly_used, 10),
    maxConcurrentConnections: parseInt(q.max_concurrent_connections, 10),
  };
}

export async function checkQuota(
  hotelId: string,
  quotaType: QuotaType,
  amount: number = 1
): Promise<boolean> {
  const res = await db.tenantQuery(
    hotelId,
    `SELECT check_tenant_quota($1::uuid, $2, $3) AS allowed`,
    [hotelId, quotaType, amount]
  );
  return res.rows[0]?.allowed === true;
}

export async function incrementUsage(
  hotelId: string,
  quotaType: QuotaType,
  amount: number = 1
): Promise<void> {
  await db.tenantQuery(
    hotelId,
    `SELECT increment_tenant_usage($1::uuid, $2, $3)`,
    [hotelId, quotaType, amount]
  );
}

export async function checkAndIncrement(
  hotelId: string,
  quotaType: QuotaType,
  amount: number = 1
): Promise<boolean> {
  const allowed = await checkQuota(hotelId, quotaType, amount);
  if (allowed) {
    await incrementUsage(hotelId, quotaType, amount);
  }
  return allowed;
}

export async function updateQuotaLimits(
  hotelId: string,
  limits: Partial<{
    aiTokensMonthlyLimit: number;
    storageBytesLimit: number;
    apiRequestsDailyLimit: number;
    whatsappMessagesMonthlyLimit: number;
    maxConcurrentConnections: number;
  }>
): Promise<void> {
  const sets: string[] = [];
  const params: any[] = [];
  let idx = 1;

  if (limits.aiTokensMonthlyLimit !== undefined) {
    sets.push(`ai_tokens_monthly_limit = $${idx++}`);
    params.push(limits.aiTokensMonthlyLimit);
  }
  if (limits.storageBytesLimit !== undefined) {
    sets.push(`storage_bytes_limit = $${idx++}`);
    params.push(limits.storageBytesLimit);
  }
  if (limits.apiRequestsDailyLimit !== undefined) {
    sets.push(`api_requests_daily_limit = $${idx++}`);
    params.push(limits.apiRequestsDailyLimit);
  }
  if (limits.whatsappMessagesMonthlyLimit !== undefined) {
    sets.push(`whatsapp_messages_monthly_limit = $${idx++}`);
    params.push(limits.whatsappMessagesMonthlyLimit);
  }
  if (limits.maxConcurrentConnections !== undefined) {
    sets.push(`max_concurrent_connections = $${idx++}`);
    params.push(limits.maxConcurrentConnections);
  }

  if (sets.length === 0) return;

  sets.push(`updated_at = CURRENT_TIMESTAMP`);
  params.push(hotelId);

  await db.tenantQuery(
    hotelId,
    `UPDATE tenant_quotas SET ${sets.join(', ')} WHERE hotel_id = $${idx}`,
    params
  );
}
