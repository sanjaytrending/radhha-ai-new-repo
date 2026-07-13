import { db } from '../db/client';
import { relaySocketEvent } from '../socket/relay';
import { getChildLogger } from '../logger';

const logger = getChildLogger('operations-laundry');

export const laundryService = {
  async list(hotelId: string, status?: string) {
    const result = await db.tenantQuery(
      hotelId,
      `SELECT lr.*, r.room_number, g.name AS guest_name, u.name AS assigned_name
       FROM laundry_requests lr
       LEFT JOIN rooms r ON lr.room_id = r.id
       LEFT JOIN guests g ON lr.guest_id = g.id
       LEFT JOIN users u ON lr.assigned_to = u.id
       WHERE lr.hotel_id = $1${status ? ' AND lr.status = $2' : ''}
       ORDER BY lr.requested_at DESC LIMIT 100`,
      status ? [hotelId, status] : [hotelId]
    );
    return result.rows;
  },

  async get(hotelId: string, id: string) {
    const result = await db.tenantQuery(
      hotelId,
      `SELECT lr.*, r.room_number, g.name AS guest_name, u.name AS assigned_name
       FROM laundry_requests lr
       LEFT JOIN rooms r ON lr.room_id = r.id
       LEFT JOIN guests g ON lr.guest_id = g.id
       LEFT JOIN users u ON lr.assigned_to = u.id
       WHERE lr.id = $1 AND lr.hotel_id = $2`,
      [id, hotelId]
    );
    return result.rows[0] || null;
  },

  async create(hotelId: string, data: any, userId?: string) {
    const result = await db.tenantQuery(
      hotelId,
      `INSERT INTO laundry_requests (hotel_id, guest_id, room_id, booking_id, request_type, service_type, items, total_items, special_instructions, pickup_location, delivery_location, notes, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13) RETURNING id`,
      [hotelId, data.guest_id, data.room_id, data.booking_id, data.request_type, data.service_type,
       JSON.stringify(data.items || []), data.total_items || 0, data.special_instructions,
       data.pickup_location, data.delivery_location, data.notes, userId || data.created_by],
      userId
    );
    const id = result.rows[0].id;
    await relaySocketEvent(hotelId, 'pipeline', { type: 'laundry_request_created', id, ...data });
    logger.info({ id }, 'Laundry request created');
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
      `UPDATE laundry_requests SET ${updates.join(', ')} WHERE id = $${idx++} AND hotel_id = $${idx}`,
      params,
      userId
    );
    await relaySocketEvent(hotelId, 'pipeline', { type: 'laundry_request_updated', id, ...data });
    logger.info({ id }, 'Laundry request updated');
  },

  async listInventory(hotelId: string) {
    const result = await db.tenantQuery(
      hotelId,
      `SELECT * FROM laundry_inventory WHERE hotel_id = $1 ORDER BY item_name`,
      [hotelId]
    );
    return result.rows;
  },

  async updateInventory(hotelId: string, id: string, data: any) {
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
      `UPDATE laundry_inventory SET ${updates.join(', ')} WHERE id = $${idx++} AND hotel_id = $${idx}`,
      params
    );
  },
};
