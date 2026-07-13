import { db } from '../db/client';
import { relaySocketEvent } from '../socket/relay';
import { getChildLogger } from '../logger';

const logger = getChildLogger('operations-lost-found');

export const lostFoundService = {
  async list(hotelId: string, status?: string, category?: string) {
    const conditions = ['lf.hotel_id = $1'];
    const params: any[] = [hotelId];
    let idx = 2;
    if (status) { conditions.push(`AND lf.status = $${idx++}`); params.push(status); }
    if (category) { conditions.push(`AND lf.category = $${idx++}`); params.push(category); }

    const result = await db.tenantQuery(
      hotelId,
      `SELECT lf.*, r.room_number, g.name AS guest_name, u.name AS found_by_name
       FROM lost_found_items lf
       LEFT JOIN rooms r ON lf.room_id = r.id
       LEFT JOIN guests g ON lf.guest_id = g.id
       LEFT JOIN users u ON lf.found_by = u.id
       WHERE ${conditions.join(' ')}
       ORDER BY lf.created_at DESC LIMIT 100`,
      params
    );
    return result.rows;
  },

  async get(hotelId: string, id: string) {
    const result = await db.tenantQuery(
      hotelId,
      `SELECT lf.*, r.room_number, g.name AS guest_name, u.name AS found_by_name
       FROM lost_found_items lf
       LEFT JOIN rooms r ON lf.room_id = r.id
       LEFT JOIN guests g ON lf.guest_id = g.id
       LEFT JOIN users u ON lf.found_by = u.id
       WHERE lf.id = $1 AND lf.hotel_id = $2`,
      [id, hotelId]
    );
    return result.rows[0] || null;
  },

  async create(hotelId: string, data: any, userId?: string) {
    const result = await db.tenantQuery(
      hotelId,
      `INSERT INTO lost_found_items (hotel_id, item_name, category, description, photos, found_location, room_id, guest_id, found_by, storage_location, notes)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING id`,
      [hotelId, data.item_name, data.category, data.description, JSON.stringify(data.photos || []),
       data.found_location, data.room_id, data.guest_id, userId || data.found_by, data.storage_location, data.notes],
      userId
    );
    const id = result.rows[0].id;
    await relaySocketEvent(hotelId, 'pipeline', { type: 'lost_found_created', id });
    logger.info({ id }, 'Lost & found item recorded');
    return id;
  },

  async update(hotelId: string, id: string, data: any, userId?: string) {
    const updates: string[] = [];
    const params: any[] = [];
    let idx = 1;
    for (const [key, value] of Object.entries(data)) {
      if (value !== undefined) {
        updates.push(`${key} = $${idx++}`);
        params.push(value);
      }
    }
    if (updates.length === 0) throw new Error('No fields to update');
    updates.push('updated_at = CURRENT_TIMESTAMP');
    params.push(id, hotelId);
    await db.tenantQuery(
      hotelId,
      `UPDATE lost_found_items SET ${updates.join(', ')} WHERE id = $${idx++} AND hotel_id = $${idx}`,
      params,
      userId
    );
    await relaySocketEvent(hotelId, 'pipeline', { type: 'lost_found_updated', id });
    logger.info({ id }, 'Lost & found item updated');
  },
};
