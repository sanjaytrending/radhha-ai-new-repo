import { db } from '../db/client';
import { relaySocketEvent } from '../socket/relay';
import { getChildLogger } from '../logger';

const logger = getChildLogger('operations-assets');

export const assetsService = {
  // Categories
  async listCategories(hotelId: string) {
    const result = await db.tenantQuery(hotelId, `SELECT * FROM asset_categories WHERE hotel_id = $1 ORDER BY name`, [hotelId]);
    return result.rows;
  },

  async createCategory(hotelId: string, data: any) {
    const result = await db.tenantQuery(
      hotelId,
      `INSERT INTO asset_categories (hotel_id, name, description, depreciation_method, useful_life_years) VALUES ($1,$2,$3,$4,$5) RETURNING id`,
      [hotelId, data.name, data.description, data.depreciation_method || 'straight_line', data.useful_life_years]
    );
    return result.rows[0].id;
  },

  // Assets
  async listAssets(hotelId: string, categoryId?: string, status?: string) {
    const conditions = ['a.hotel_id = $1'];
    const params: any[] = [hotelId];
    let idx = 2;
    if (categoryId) { conditions.push(`AND a.category_id = $${idx++}`); params.push(categoryId); }
    if (status) { conditions.push(`AND a.status = $${idx++}`); params.push(status); }

    const result = await db.tenantQuery(
      hotelId,
      `SELECT a.*, ac.name AS category_name, r.room_number, u.name AS assigned_name
       FROM assets a
       LEFT JOIN asset_categories ac ON a.category_id = ac.id
       LEFT JOIN rooms r ON a.room_id = r.id
       LEFT JOIN users u ON a.assigned_to = u.id
       WHERE ${conditions.join(' ')}
       ORDER BY a.created_at DESC LIMIT 100`,
      params
    );
    return result.rows;
  },

  async getAsset(hotelId: string, id: string) {
    const result = await db.tenantQuery(
      hotelId,
      `SELECT a.*, ac.name AS category_name, r.room_number, u.name AS assigned_name
       FROM assets a
       LEFT JOIN asset_categories ac ON a.category_id = ac.id
       LEFT JOIN rooms r ON a.room_id = r.id
       LEFT JOIN users u ON a.assigned_to = u.id
       WHERE a.id = $1 AND a.hotel_id = $2`,
      [id, hotelId]
    );
    return result.rows[0] || null;
  },

  async createAsset(hotelId: string, data: any) {
    const result = await db.tenantQuery(
      hotelId,
      `INSERT INTO assets (hotel_id, category_id, asset_name, asset_tag, serial_number, qr_code, brand, model, location, room_id, status, purchase_date, purchase_price, current_value, warranty_expiry, vendor, vendor_contact, notes, assigned_to, last_maintenance_date, next_maintenance_date, maintenance_interval_days)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22) RETURNING id`,
      [hotelId, data.category_id, data.asset_name, data.asset_tag, data.serial_number, data.qr_code,
       data.brand, data.model, data.location, data.room_id, data.status || 'active', data.purchase_date,
       data.purchase_price, data.current_value, data.warranty_expiry, data.vendor, data.vendor_contact,
       data.notes, data.assigned_to, data.last_maintenance_date, data.next_maintenance_date,
       data.maintenance_interval_days]
    );
    return result.rows[0].id;
  },

  async updateAsset(hotelId: string, id: string, data: any) {
    const updates: string[] = [];
    const params: any[] = [];
    let idx = 1;
    for (const [key, value] of Object.entries(data)) {
      if (value !== undefined) { updates.push(`${key} = $${idx++}`); params.push(value); }
    }
    if (updates.length === 0) throw new Error('No fields');
    updates.push('updated_at = CURRENT_TIMESTAMP');
    params.push(id, hotelId);
    await db.tenantQuery(hotelId, `UPDATE assets SET ${updates.join(', ')} WHERE id = $${idx++} AND hotel_id = $${idx}`, params);
  },

  // Maintenance Logs
  async listMaintenanceLogs(hotelId: string, assetId?: string) {
    const result = await db.tenantQuery(
      hotelId,
      `SELECT aml.*, a.asset_name
       FROM asset_maintenance_logs aml
       JOIN assets a ON aml.asset_id = a.id
       WHERE aml.hotel_id = $1${assetId ? ' AND aml.asset_id = $2' : ''}
       ORDER BY aml.created_at DESC LIMIT 100`,
      assetId ? [hotelId, assetId] : [hotelId]
    );
    return result.rows;
  },

  async createMaintenanceLog(hotelId: string, data: any) {
    const result = await db.tenantQuery(
      hotelId,
      `INSERT INTO asset_maintenance_logs (hotel_id, asset_id, maintenance_type, description, cost, performed_by, notes)
       VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`,
      [hotelId, data.asset_id, data.maintenance_type, data.description, data.cost || 0, data.performed_by, data.notes]
    );
    return result.rows[0].id;
  },
};
