import { db } from '../db/client';
import { logger } from '../logger';
import crypto from 'crypto';

function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\w ]+/g, '')
    .replace(/ +/g, '-');
}

export class AgencyService {
  static async createAgency(data: {
    name: string;
    email: string;
    phone?: string;
    region?: string;
    subscription_tier?: string;
  }) {
    const slug = slugify(data.name) + '-' + crypto.randomBytes(3).toString('hex');
    const res = await db.query(
      `INSERT INTO agencies (name, slug, email, phone, region, subscription_tier)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING *`,
      [data.name, slug, data.email, data.phone || null, data.region || 'us', data.subscription_tier || 'starter']
    );
    logger.info({ agency_id: res.rows[0].id }, 'Agency created');
    return res.rows[0];
  }

  static async getAgency(id: string) {
    const res = await db.query('SELECT * FROM agencies WHERE id = $1', [id]);
    return res.rows[0] || null;
  }

  static async getAgencyBySlug(slug: string) {
    const res = await db.query('SELECT * FROM agencies WHERE slug = $1', [slug]);
    return res.rows[0] || null;
  }

  static async listAgencies(filter?: { status?: string; tier?: string }) {
    let query = 'SELECT * FROM agencies WHERE 1=1';
    const params: any[] = [];
    if (filter?.status) {
      params.push(filter.status);
      query += ` AND status = $${params.length}`;
    }
    if (filter?.tier) {
      params.push(filter.tier);
      query += ` AND subscription_tier = $${params.length}`;
    }
    query += ' ORDER BY created_at DESC';
    const res = await db.query(query, params);
    return res.rows;
  }

  static async updateAgency(id: string, data: Partial<AgencyFieldUpdate>) {
    const sets: string[] = [];
    const params: any[] = [];
    let idx = 1;
    for (const [key, value] of Object.entries(data)) {
      if (value !== undefined) {
        sets.push(`${key} = $${idx++}`);
        params.push(value);
      }
    }
    if (sets.length === 0) return null;
    params.push(id);
    const res = await db.query(
      `UPDATE agencies SET ${sets.join(', ')}, updated_at = CURRENT_TIMESTAMP WHERE id = $${idx} RETURNING *`,
      params
    );
    return res.rows[0];
  }

  static async suspendAgency(id: string) {
    const res = await db.query(
      `UPDATE agencies SET status = 'suspended', updated_at = CURRENT_TIMESTAMP WHERE id = $1 RETURNING *`,
      [id]
    );
    await db.query('UPDATE hotels SET status = $1 WHERE agency_id = $2', ['suspended', id]);
    logger.warn({ agency_id: id }, 'Agency suspended');
    return res.rows[0];
  }

  static async restoreAgency(id: string) {
    const res = await db.query(
      `UPDATE agencies SET status = 'active', updated_at = CURRENT_TIMESTAMP WHERE id = $1 RETURNING *`,
      [id]
    );
    await db.query('UPDATE hotels SET status = $1 WHERE agency_id = $2 AND status = $3', ['active', id, 'suspended']);
    logger.info({ agency_id: id }, 'Agency restored');
    return res.rows[0];
  }

  static async archiveAgency(id: string) {
    const res = await db.query(
      `UPDATE agencies SET status = 'archived', updated_at = CURRENT_TIMESTAMP WHERE id = $1 RETURNING *`,
      [id]
    );
    await db.query('UPDATE hotels SET status = $1 WHERE agency_id = $2', ['archived', id]);
    logger.info({ agency_id: id }, 'Agency archived');
    return res.rows[0];
  }

  static async getAgencyStats(id: string) {
    const res = await db.query(
      `SELECT
         (SELECT COUNT(*) FROM hotels WHERE agency_id = $1) as total_hotels,
         (SELECT COUNT(*) FROM hotels WHERE agency_id = $1 AND status = 'active') as active_hotels,
         (SELECT COUNT(*) FROM agency_team WHERE agency_id = $1) as team_members,
         (SELECT COUNT(*) FROM agency_invoices WHERE agency_id = $1 AND status = 'paid') as total_invoices,
         (SELECT COALESCE(SUM(total_amount), 0) FROM agency_invoices WHERE agency_id = $1 AND status = 'paid') as total_revenue
       `,
      [id]
    );
    return res.rows[0];
  }

  static async logAudit(agencyId: string, actorId: string | undefined, action: string, resourceType: string, resourceId: string | undefined, details?: Record<string, any>, ipAddress?: string) {
    await db.query(
      `INSERT INTO agency_audit_logs (agency_id, actor_id, action, resource_type, resource_id, details, ip_address)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [agencyId, actorId || null, action, resourceType, resourceId || null, JSON.stringify(details || {}), ipAddress || null]
    );
  }

  static async addTeamMember(agencyId: string, userId: string, role: string, invitedBy?: string) {
    const res = await db.query(
      `INSERT INTO agency_team (agency_id, user_id, role, invited_at)
       VALUES ($1, $2, $3, CURRENT_TIMESTAMP)
       ON CONFLICT (agency_id, user_id) DO UPDATE SET role = $3, is_active = TRUE
       RETURNING *`,
      [agencyId, userId, role]
    );
    await this.logAudit(agencyId, invitedBy, 'team_member_added', 'agency_team', res.rows[0].id, { userId, role });
    return res.rows[0];
  }

  static async removeTeamMember(agencyId: string, userId: string, removedBy?: string) {
    await db.query(
      `UPDATE agency_team SET is_active = FALSE WHERE agency_id = $1 AND user_id = $2`,
      [agencyId, userId]
    );
    await this.logAudit(agencyId, removedBy, 'team_member_removed', 'agency_team', undefined, { userId });
  }

  static async createApiKey(agencyId: string, name: string, scopes: string[], createdBy?: string) {
    const keyRaw = crypto.randomBytes(32).toString('hex');
    const keyPrefix = keyRaw.substring(0, 8);
    const keyHash = crypto.createHash('sha256').update(keyRaw).digest('hex');
    await db.query(
      `INSERT INTO agency_api_keys (agency_id, name, key_hash, key_prefix, scopes, created_by)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [agencyId, name, keyHash, keyPrefix, JSON.stringify(scopes), createdBy || null]
    );
    await this.logAudit(agencyId, createdBy, 'api_key_created', 'agency_api_keys', undefined, { name, scopes });
    return { key: `${keyPrefix}_${keyRaw}`, keyPrefix };
  }

  static async validateApiKey(keyRaw: string): Promise<{ agencyId: string; valid: boolean } | null> {
    const parts = keyRaw.split('_');
    if (parts.length !== 2) return null;
    const keyPrefix = parts[0];
    const key = parts[1];
    const keyHash = crypto.createHash('sha256').update(key).digest('hex');
    const res = await db.query(
      `SELECT agency_id FROM agency_api_keys
       WHERE key_prefix = $1 AND key_hash = $2 AND is_active = TRUE AND (expires_at IS NULL OR expires_at > CURRENT_TIMESTAMP)`,
      [keyPrefix, keyHash]
    );
    if (res.rows.length === 0) return null;
    await db.query(`UPDATE agency_api_keys SET last_used_at = CURRENT_TIMESTAMP WHERE key_prefix = $1`, [keyPrefix]);
    return { agencyId: res.rows[0].agency_id, valid: true };
  }
}

interface AgencyFieldUpdate {
  name: string;
  legal_name: string;
  tax_id: string;
  email: string;
  phone: string;
  website: string;
  address: string;
  city: string;
  state: string;
  country: string;
  postal_code: string;
  region: string;
  subscription_tier: string;
  max_hotels: number;
  max_staff: number;
  white_label_enabled: boolean;
  custom_domain_enabled: boolean;
  api_access_enabled: boolean;
  marketplace_enabled: boolean;
  metadata: Record<string, any>;
  settings: Record<string, any>;
}
