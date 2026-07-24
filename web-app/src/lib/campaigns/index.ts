import { db } from '@/lib/db/client';
import { getChildLogger } from '@/lib/logger';
import { sendWhatsAppMessage } from '@/lib/whatsapp/api';
import { queryGuestsByFilter, CampaignTargetFilter } from './targeting';

const logger = getChildLogger('campaigns');

export interface CampaignInput {
  name: string;
  type: 'template' | 'text';
  template_name?: string;
  template_language?: string;
  template_components?: any[];
  message_text?: string;
  target_filter?: CampaignTargetFilter;
  scheduled_at?: string;
}

export async function createCampaign(hotelId: string, data: CampaignInput) {
  // A campaign with a scheduled_at time is marked 'scheduled' so the scheduler
  // (Trigger.dev scheduled-campaign task or the serverless cron) can auto-launch it.
  // Otherwise it stays as a 'draft' the user launches manually.
  const initialStatus = data.scheduled_at ? 'scheduled' : 'draft';
  const sql = `
    INSERT INTO campaigns (hotel_id, name, type, template_name, template_language, template_components, message_text, target_filter, scheduled_at, status, created_by)
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
    RETURNING id, hotel_id, name, type, status, template_name, template_language, template_components, message_text, target_filter, scheduled_at, created_at
  `;
  const userId = null;
  const result = await db.tenantQuery(hotelId, sql, [
    hotelId,
    data.name,
    data.type,
    data.template_name || null,
    data.template_language || 'en_US',
    data.template_components ? JSON.stringify(data.template_components) : null,
    data.message_text || null,
    JSON.stringify(data.target_filter),
    data.scheduled_at || null,
    initialStatus,
    userId,
  ]);

  const campaign = result.rows[0];

  await db.tenantQuery(hotelId, `
    INSERT INTO campaign_analytics (campaign_id, hotel_id, total_sent, total_delivered, total_read, total_replied, total_converted, revenue_generated, coupon_claim_count)
    VALUES ($1, $2, 0, 0, 0, 0, 0, 0, 0)
  `, [campaign.id, hotelId]);

  return campaign;
}

export async function updateCampaign(campaignId: string, data: Partial<CampaignInput & { status?: string }>) {
  const lookupRes = await db.query('SELECT hotel_id, status FROM campaigns WHERE id = $1', [campaignId]);
  if (lookupRes.rowCount === 0) throw new Error('Campaign not found');
  const hotelId = lookupRes.rows[0].hotel_id;

  const sets: string[] = [];
  const params: any[] = [];
  let idx = 1;

  if (data.name !== undefined) { sets.push(`name = $${idx}`); params.push(data.name); idx++; }
  if (data.type !== undefined) { sets.push(`type = $${idx}`); params.push(data.type); idx++; }
  if (data.template_name !== undefined) { sets.push(`template_name = $${idx}`); params.push(data.template_name); idx++; }
  if (data.template_language !== undefined) { sets.push(`template_language = $${idx}`); params.push(data.template_language); idx++; }
  if (data.template_components !== undefined) { sets.push(`template_components = $${idx}`); params.push(JSON.stringify(data.template_components)); idx++; }
  if (data.message_text !== undefined) { sets.push(`message_text = $${idx}`); params.push(data.message_text); idx++; }
  if (data.target_filter !== undefined) { sets.push(`target_filter = $${idx}`); params.push(JSON.stringify(data.target_filter)); idx++; }
  if (data.scheduled_at !== undefined) { sets.push(`scheduled_at = $${idx}`); params.push(data.scheduled_at); idx++; }
  // If a scheduled_at was supplied but no explicit status override given, flip the
  // campaign into 'scheduled' so the scheduler will auto-launch it.
  if (data.scheduled_at !== undefined && data.status === undefined) {
    sets.push(`status = 'scheduled'`);
  }
  if (data.status !== undefined) { sets.push(`status = $${idx}`); params.push(data.status); idx++; }

  if (sets.length === 0) {
    return getCampaign(campaignId);
  }

  const sql = `UPDATE campaigns SET ${sets.join(', ')} WHERE id = $${idx} RETURNING *`;
  params.push(campaignId);

  const result = await db.tenantQuery(hotelId, sql, params);
  return result.rows[0];
}

export async function getCampaign(campaignId: string) {
  const lookupRes = await db.query('SELECT hotel_id FROM campaigns WHERE id = $1', [campaignId]);
  if (lookupRes.rowCount === 0) throw new Error('Campaign not found');
  const hotelId = lookupRes.rows[0].hotel_id;

  const sql = `
    SELECT c.*, ca.total_sent, ca.total_delivered, ca.total_read, ca.total_replied, ca.total_converted, ca.revenue_generated, ca.coupon_claim_count
    FROM campaigns c
    LEFT JOIN campaign_analytics ca ON ca.campaign_id = c.id
    WHERE c.id = $1 AND c.hotel_id = $2
  `;
  const result = await db.tenantQuery(hotelId, sql, [campaignId, hotelId]);
  return result.rows[0] || null;
}

export async function listCampaigns(
  hotelId: string,
  filters?: { status?: string; type?: string }
) {
  const conditions: string[] = ['c.hotel_id = $1'];
  const params: any[] = [hotelId];
  let idx = 2;

  if (filters?.status) {
    conditions.push(`c.status = $${idx}`);
    params.push(filters.status);
    idx++;
  }

  if (filters?.type) {
    conditions.push(`c.type = $${idx}`);
    params.push(filters.type);
    idx++;
  }

  const sql = `
    SELECT c.*, ca.total_sent, ca.total_delivered, ca.total_read, ca.total_replied, ca.total_converted, ca.revenue_generated, ca.coupon_claim_count
    FROM campaigns c
    LEFT JOIN campaign_analytics ca ON ca.campaign_id = c.id
    WHERE ${conditions.join(' AND ')}
    ORDER BY c.created_at DESC
  `;
  const result = await db.tenantQuery(hotelId, sql, params);
  return result.rows;
}

export async function deleteCampaign(campaignId: string) {
  const lookupRes = await db.query('SELECT hotel_id, status FROM campaigns WHERE id = $1', [campaignId]);
  if (lookupRes.rowCount === 0) throw new Error('Campaign not found');
  const hotelId = lookupRes.rows[0].hotel_id;

  const sql = `UPDATE campaigns SET status = 'archived' WHERE id = $1 AND hotel_id = $2 RETURNING *`;
  const result = await db.tenantQuery(hotelId, sql, [campaignId, hotelId]);
  return result.rows[0];
}

export async function pauseCampaign(campaignId: string) {
  return updateCampaign(campaignId, { status: 'paused' });
}

export async function launchCampaign(campaignId: string) {
  const lookupRes = await db.query('SELECT hotel_id, status, type, template_name, template_language, template_components, message_text, target_filter FROM campaigns WHERE id = $1', [campaignId]);
  if (lookupRes.rowCount === 0) throw new Error('Campaign not found');

  const campaign = lookupRes.rows[0];
  const hotelId = campaign.hotel_id;

  if (campaign.status !== 'draft' && campaign.status !== 'scheduled') {
    throw new Error(`Campaign cannot be launched from status: ${campaign.status}`);
  }

  await db.tenantQuery(hotelId, `UPDATE campaigns SET status = 'active', started_at = CURRENT_TIMESTAMP WHERE id = $1`, [campaignId]);

  let totalSent = 0;
  let totalFailed = 0;

  try {
    const filter = campaign.target_filter || {};
    const guests = await queryGuestsByFilter(hotelId, filter);

    for (const guest of guests) {
      if (!guest.phone) continue;

      try {
        const convRes = await db.tenantQuery(
          hotelId,
          `SELECT id FROM conversations WHERE hotel_id = $1 AND guest_id = $2 AND platform = 'whatsapp' LIMIT 1`,
          [hotelId, guest.id]
        );

        let conversationId: string;
        if (convRes.rowCount && convRes.rowCount > 0) {
          conversationId = convRes.rows[0].id;
        } else {
          const createConv = await db.tenantQuery(
            hotelId,
            `INSERT INTO conversations (hotel_id, guest_id, platform, status, responder_mode) VALUES ($1, $2, 'whatsapp', 'active', 'ai') RETURNING id`,
            [hotelId, guest.id]
          );
          conversationId = createConv.rows[0].id;
        }

        if (campaign.type === 'template' && campaign.template_name) {
          await sendWhatsAppMessage(
            hotelId,
            conversationId,
            guest.phone,
            {
              type: 'template',
              templateName: campaign.template_name,
              templateLanguage: campaign.template_language || 'en_US',
              templateComponents: campaign.template_components || [],
            }
          );
        } else if (campaign.type === 'text' && campaign.message_text) {
          const personalizedMessage = campaign.message_text
            .replace(/\{\{guest_name\}\}/g, guest.name);

          await sendWhatsAppMessage(
            hotelId,
            conversationId,
            guest.phone,
            {
              type: 'text',
              text: personalizedMessage,
            }
          );
        }

        totalSent++;
      } catch (err: any) {
        totalFailed++;
        logger.error({ err, guestId: guest.id }, `Failed to send campaign message to guest ${guest.id}`);
      }
    }

    await db.tenantQuery(
      hotelId,
      `UPDATE campaign_analytics SET total_sent = total_sent + $1 WHERE campaign_id = $2`,
      [totalSent, campaignId]
    );

    await db.tenantQuery(
      hotelId,
      `UPDATE campaigns SET status = 'completed', completed_at = CURRENT_TIMESTAMP WHERE id = $1`,
      [campaignId]
    );

    return { success: true, totalSent, totalFailed, totalGuests: guests.length };
  } catch (err: any) {
    await db.tenantQuery(hotelId, `UPDATE campaigns SET status = 'failed' WHERE id = $1`, [campaignId]);
    throw err;
  }
}

/**
 * Finds all campaigns that are marked 'scheduled' and whose scheduled_at has
 * arrived, then launches them. Safe to call from any context (Trigger.dev
 * scheduled-campaign task or the serverless cron) — it performs no external
 * scheduling dependency, so campaigns launch reliably on every platform.
 * Idempotent: a campaign is flipped to 'active'/'completed' by launchCampaign
 * so it will not be picked up again.
 */
export async function processScheduledCampaigns(): Promise<{ triggeredCount: number; launched: string[] }> {
  const res = await db.query(`
    SELECT c.id, c.hotel_id, c.name
    FROM campaigns c
    WHERE c.status = 'scheduled'
      AND c.scheduled_at IS NOT NULL
      AND c.scheduled_at <= NOW()
    ORDER BY c.scheduled_at ASC
  `);

  const launched: string[] = [];
  for (const campaign of res.rows) {
    try {
      logger.info(`Launching scheduled campaign: ${campaign.name} (${campaign.id})`);
      await launchCampaign(campaign.id);
      launched.push(campaign.id);
    } catch (err: any) {
      logger.error({ err, campaignId: campaign.id }, 'Failed to launch scheduled campaign');
    }
  }

  return { triggeredCount: res.rowCount ?? 0, launched };
}

export async function getCampaignAnalytics(campaignId: string) {
  const lookupRes = await db.query('SELECT hotel_id FROM campaigns WHERE id = $1', [campaignId]);
  if (lookupRes.rowCount === 0) throw new Error('Campaign not found');
  const hotelId = lookupRes.rows[0].hotel_id;

  const sql = `
    SELECT ca.*, c.name as campaign_name, c.status, c.type
    FROM campaign_analytics ca
    JOIN campaigns c ON ca.campaign_id = c.id
    WHERE ca.campaign_id = $1 AND ca.hotel_id = $2
  `;
  const result = await db.tenantQuery(hotelId, sql, [campaignId, hotelId]);
  return result.rows[0] || null;
}

export async function getCampaignAggregatedAnalytics(hotelId: string) {
  const sql = `
    SELECT
      COUNT(*) as total_campaigns,
      COALESCE(SUM(ca.total_sent), 0) as total_messages_sent,
      COALESCE(SUM(ca.total_delivered), 0) as total_messages_delivered,
      COALESCE(SUM(ca.total_read), 0) as total_messages_read,
      COALESCE(SUM(ca.total_replied), 0) as total_replies,
      COALESCE(SUM(ca.total_converted), 0) as total_conversions,
      COALESCE(SUM(ca.revenue_generated), 0) as total_revenue,
      COALESCE(SUM(ca.coupon_claim_count), 0) as total_coupon_claims
    FROM campaigns c
    LEFT JOIN campaign_analytics ca ON ca.campaign_id = c.id
    WHERE c.hotel_id = $1 AND c.status NOT IN ('archived')
  `;
  const result = await db.tenantQuery(hotelId, sql, [hotelId]);
  return result.rows[0];
}
