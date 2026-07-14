import { db } from '../db/client';
import { logger } from '../logger';

export class MarketplaceService {
  static async listItems(category?: string) {
    let query = 'SELECT * FROM marketplace_items WHERE is_active = TRUE';
    const params: any[] = [];
    if (category) {
      params.push(category);
      query += ` AND category = $${params.length}`;
    }
    query += ' ORDER BY is_verified DESC, download_count DESC';
    const res = await db.query(query, params);
    return res.rows;
  }

  static async getItem(slug: string) {
    const res = await db.query('SELECT * FROM marketplace_items WHERE slug = $1', [slug]);
    return res.rows[0] || null;
  }

  static async getItemById(id: string) {
    const res = await db.query('SELECT * FROM marketplace_items WHERE id = $1', [id]);
    return res.rows[0] || null;
  }

  static async publishItem(data: {
    name: string;
    slug: string;
    description?: string;
    category: string;
    item_type: string;
    publisher_id?: string;
    publisher_name?: string;
    version: string;
    price: number;
    currency?: string;
    is_free?: boolean;
    permissions_required?: string[];
    icon_url?: string;
    documentation_url?: string;
    metadata?: Record<string, any>;
  }) {
    const res = await db.query(
      `INSERT INTO marketplace_items (name, slug, description, category, item_type, publisher_id,
         publisher_name, version, price, currency, is_free, permissions_required, icon_url, documentation_url, metadata)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
       ON CONFLICT (slug) DO UPDATE SET
         name = $1, description = $3, version = $8, price = $9, updated_at = CURRENT_TIMESTAMP
       RETURNING *`,
      [
        data.name, data.slug, data.description || null, data.category, data.item_type,
        data.publisher_id || null, data.publisher_name || null, data.version,
        data.price, data.currency || 'USD', data.is_free ?? false,
        JSON.stringify(data.permissions_required || []), data.icon_url || null,
        data.documentation_url || null, JSON.stringify(data.metadata || {}),
      ]
    );

    await db.query(
      `INSERT INTO marketplace_versions (item_id, version, package_url, package_hash)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (item_id, version) DO NOTHING`,
      [res.rows[0].id, data.version, null, null]
    );

    return res.rows[0];
  }

  static async addVersion(itemId: string, version: string, data: {
    changelog?: string;
    package_url?: string;
    package_hash?: string;
    requirements?: Record<string, any>;
  }) {
    const res = await db.query(
      `INSERT INTO marketplace_versions (item_id, version, changelog, package_url, package_hash, requirements)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (item_id, version) DO UPDATE SET
         changelog = $3, package_url = $4, package_hash = $5, requirements = $6
       RETURNING *`,
      [itemId, version, data.changelog || null, data.package_url || null,
       data.package_hash || null, JSON.stringify(data.requirements || {})]
    );
    await db.query('UPDATE marketplace_items SET version = $1 WHERE id = $2', [version, itemId]);
    return res.rows[0];
  }

  static async getVersions(itemId: string) {
    const res = await db.query(
      'SELECT * FROM marketplace_versions WHERE item_id = $1 ORDER BY created_at DESC',
      [itemId]
    );
    return res.rows;
  }

  static async install(hotelId: string | undefined, agencyId: string | undefined, itemId: string, version?: string, installedBy?: string) {
    const item = await this.getItemById(itemId);
    if (!item) throw new Error('Item not found');

    const installVersion = version || item.version;

    const existing = await db.query(
      `SELECT id FROM marketplace_installations WHERE item_id = $1 AND hotel_id = $2`,
      [itemId, hotelId || null]
    );

    if (existing.rows.length > 0) {
      const res = await db.query(
        `UPDATE marketplace_installations SET installed_version = $1, status = 'active', updated_at = CURRENT_TIMESTAMP WHERE id = $2 RETURNING *`,
        [installVersion, existing.rows[0].id]
      );
      return res.rows[0];
    }

    const res = await db.query(
      `INSERT INTO marketplace_installations (item_id, hotel_id, agency_id, installed_version, status, installed_by)
       VALUES ($1, $2, $3, $4, 'installed', $5)
       RETURNING *`,
      [itemId, hotelId || null, agencyId || null, installVersion, installedBy || null]
    );

    await db.query('UPDATE marketplace_items SET download_count = download_count + 1 WHERE id = $1', [itemId]);
    logger.info({ itemId, hotelId, version: installVersion }, 'Marketplace item installed');
    return res.rows[0];
  }

  static async uninstall(installationId: string) {
    await db.query(
      `UPDATE marketplace_installations SET status = 'uninstalled', updated_at = CURRENT_TIMESTAMP WHERE id = $1`,
      [installationId]
    );
  }

  static async getInstallations(hotelId?: string, agencyId?: string) {
    if (hotelId) {
      const res = await db.query(
        `SELECT mi.*, m.name as item_name, m.slug as item_slug, m.category, m.icon_url
         FROM marketplace_installations mi
         JOIN marketplace_items m ON m.id = mi.item_id
         WHERE mi.hotel_id = $1
         ORDER BY mi.installed_at DESC`,
        [hotelId]
      );
      return res.rows;
    }
    if (agencyId) {
      const res = await db.query(
        `SELECT mi.*, m.name as item_name, m.slug as item_slug, m.category, m.icon_url
         FROM marketplace_installations mi
         JOIN marketplace_items m ON m.id = mi.item_id
         WHERE mi.agency_id = $1
         ORDER BY mi.installed_at DESC`,
        [agencyId]
      );
      return res.rows;
    }
    return [];
  }

  static async rollback(hotelId: string, itemId: string) {
    const installation = await db.query(
      `SELECT * FROM marketplace_installations WHERE item_id = $1 AND hotel_id = $2 AND status IN ('installed', 'active')`,
      [itemId, hotelId]
    );
    if (installation.rows.length === 0) throw new Error('No active installation found');

    const versions = await this.getVersions(itemId);
    if (versions.length < 2) throw new Error('No previous version to rollback to');

    const previousVersion = versions[1];
    await db.query(
      `UPDATE marketplace_installations SET installed_version = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2`,
      [previousVersion.version, installation.rows[0].id]
    );

    return { itemId, previousVersion: previousVersion.version };
  }
}
