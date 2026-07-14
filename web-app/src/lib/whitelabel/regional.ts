import { db } from '../db/client';

export class RegionalService {
  static async getRegions() {
    const res = await db.query('SELECT * FROM regions WHERE is_active = TRUE ORDER BY sort_order');
    return res.rows;
  }

  static async getRegion(code: string) {
    const res = await db.query('SELECT * FROM regions WHERE code = $1', [code]);
    return res.rows[0] || null;
  }

  static async getRegionProviders(regionCode: string) {
    const res = await db.query(
      'SELECT * FROM region_providers WHERE region_code = $1 AND is_active = TRUE ORDER BY priority',
      [regionCode]
    );
    return res.rows;
  }

  static async assignTenantToRegion(hotelId: string | undefined, agencyId: string | undefined, regionCode: string, assignedBy?: string) {
    if (hotelId) {
      await db.query(
        `INSERT INTO region_tenant_assignments (hotel_id, region_code, assigned_by)
         VALUES ($1, $2, $3)
         ON CONFLICT (hotel_id) DO UPDATE SET region_code = $2, assigned_by = $3, assigned_at = CURRENT_TIMESTAMP`,
        [hotelId, regionCode, assignedBy || null]
      );
      await db.query('UPDATE hotels SET region_code = $1 WHERE id = $2', [regionCode, hotelId]);
    }
    if (agencyId) {
      await db.query(
        `INSERT INTO region_tenant_assignments (agency_id, region_code, assigned_by)
         VALUES ($1, $2, $3)
         ON CONFLICT (agency_id) DO UPDATE SET region_code = $2, assigned_by = $3, assigned_at = CURRENT_TIMESTAMP`,
        [agencyId, regionCode, assignedBy || null]
      );
    }
    return { hotelId, agencyId, regionCode };
  }

  static async getTenantRegion(hotelId: string) {
    const res = await db.query(
      `SELECT r.* FROM regions r
       JOIN region_tenant_assignments rta ON rta.region_code = r.code
       WHERE rta.hotel_id = $1`,
      [hotelId]
    );
    return res.rows[0] || null;
  }

  static async getProviderForTenant(hotelId: string, providerType: string) {
    const region = await this.getTenantRegion(hotelId);
    if (!region) return null;

    const providers = await this.getRegionProviders(region.code);
    return providers.find(p => p.provider_type === providerType) || null;
  }

  static async getAllProvidersByType(providerType: string, regionCode?: string) {
    let query = 'SELECT * FROM region_providers WHERE provider_type = $1 AND is_active = TRUE';
    const params: any[] = [providerType];

    if (regionCode) {
      params.push(regionCode);
      query += ` AND region_code = $${params.length}`;
    }

    query += ' ORDER BY priority';
    const res = await db.query(query, params);
    return res.rows;
  }
}
