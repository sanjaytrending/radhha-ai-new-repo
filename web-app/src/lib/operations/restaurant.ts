import { db } from '../db/client';
import { relaySocketEvent } from '../socket/relay';
import { getChildLogger } from '../logger';

const logger = getChildLogger('operations-restaurant');

export const restaurantService = {
  // Menus
  async listMenus(hotelId: string) {
    const result = await db.tenantQuery(
      hotelId,
      `SELECT * FROM restaurant_menus WHERE hotel_id = $1 ORDER BY sort_order, name`,
      [hotelId]
    );
    return result.rows;
  },

  async createMenu(hotelId: string, data: any) {
    const result = await db.tenantQuery(
      hotelId,
      `INSERT INTO restaurant_menus (hotel_id, name, description, category, sort_order) VALUES ($1,$2,$3,$4,$5) RETURNING id`,
      [hotelId, data.name, data.description, data.category, data.sort_order || 0]
    );
    return result.rows[0].id;
  },

  async updateMenu(hotelId: string, id: string, data: any) {
    await db.tenantQuery(
      hotelId,
      `UPDATE restaurant_menus SET name=$1, description=$2, category=$3, is_active=$4, sort_order=$5, updated_at=CURRENT_TIMESTAMP WHERE id=$6 AND hotel_id=$7`,
      [data.name, data.description, data.category, data.is_active, data.sort_order, id, hotelId]
    );
  },

  // Menu Items
  async listMenuItems(hotelId: string, menuId?: string) {
    const result = await db.tenantQuery(
      hotelId,
      `SELECT mi.*, rm.name AS menu_name
       FROM menu_items mi
       JOIN restaurant_menus rm ON mi.menu_id = rm.id
       WHERE mi.hotel_id = $1${menuId ? ' AND mi.menu_id = $2' : ''}
       ORDER BY mi.sort_order, mi.name`,
      menuId ? [hotelId, menuId] : [hotelId]
    );
    return result.rows;
  },

  async createMenuItem(hotelId: string, data: any) {
    const result = await db.tenantQuery(
      hotelId,
      `INSERT INTO menu_items (hotel_id, menu_id, name, description, price, currency, category, modifiers, is_available, is_taxable, tax_percentage, image_url, sort_order)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING id`,
      [hotelId, data.menu_id, data.name, data.description, data.price, data.currency || 'INR',
       data.category, JSON.stringify(data.modifiers || []), data.is_available !== false,
       data.is_taxable !== false, data.tax_percentage || 0, data.image_url, data.sort_order || 0]
    );
    return result.rows[0].id;
  },

  async updateMenuItem(hotelId: string, id: string, data: any) {
    const updates: string[] = [];
    const params: any[] = [];
    let idx = 1;
    for (const [key, value] of Object.entries(data)) {
      if (value !== undefined) {
        updates.push(`${key} = $${idx++}`);
        params.push(value);
      }
    }
    if (updates.length === 0) throw new Error('No fields');
    updates.push('updated_at = CURRENT_TIMESTAMP');
    params.push(id, hotelId);
    await db.tenantQuery(hotelId, `UPDATE menu_items SET ${updates.join(', ')} WHERE id = $${idx++} AND hotel_id = $${idx}`, params);
  },

  // Tables
  async listTables(hotelId: string) {
    const result = await db.tenantQuery(hotelId, `SELECT * FROM restaurant_tables WHERE hotel_id = $1 ORDER BY table_number`, [hotelId]);
    return result.rows;
  },

  async createTable(hotelId: string, data: any) {
    const result = await db.tenantQuery(
      hotelId,
      `INSERT INTO restaurant_tables (hotel_id, table_number, capacity, section) VALUES ($1,$2,$3,$4) RETURNING id`,
      [hotelId, data.table_number, data.capacity, data.section]
    );
    return result.rows[0].id;
  },

  async updateTable(hotelId: string, id: string, data: any) {
    await db.tenantQuery(
      hotelId,
      `UPDATE restaurant_tables SET capacity=$1, section=$2, status=$3, updated_at=CURRENT_TIMESTAMP WHERE id=$4 AND hotel_id=$5`,
      [data.capacity, data.section, data.status, id, hotelId]
    );
  },

  // Orders
  async listOrders(hotelId: string, status?: string) {
    const result = await db.tenantQuery(
      hotelId,
      `SELECT ro.*, rt.table_number, g.name AS guest_name, u.name AS served_by_name
       FROM restaurant_orders ro
       LEFT JOIN restaurant_tables rt ON ro.table_id = rt.id
       LEFT JOIN guests g ON ro.guest_id = g.id
       LEFT JOIN users u ON ro.served_by = u.id
       WHERE ro.hotel_id = $1${status ? ' AND ro.status = $2' : ''}
       ORDER BY ro.created_at DESC LIMIT 100`,
      status ? [hotelId, status] : [hotelId]
    );
    return result.rows;
  },

  async createOrder(hotelId: string, data: any, userId?: string) {
    const result = await db.tenantQuery(
      hotelId,
      `INSERT INTO restaurant_orders (hotel_id, table_id, guest_id, booking_id, order_type, status, items, subtotal, tax_amount, service_charge, discount_amount, total_amount, notes, served_by, room_number, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16) RETURNING id`,
      [hotelId, data.table_id, data.guest_id, data.booking_id, data.order_type, data.status || 'pending',
       JSON.stringify(data.items || []), data.subtotal || 0, data.tax_amount || 0, data.service_charge || 0,
       data.discount_amount || 0, data.total_amount || 0, data.notes, userId || data.served_by,
       data.room_number, userId || data.created_by],
      userId
    );
    const id = result.rows[0].id;
    await relaySocketEvent(hotelId, 'pipeline', { type: 'restaurant_order_created', id });
    logger.info({ id }, 'Restaurant order created');
    return id;
  },

  async updateOrder(hotelId: string, id: string, data: any) {
    const updates: string[] = [];
    const params: any[] = [];
    let idx = 1;
    for (const [key, rawValue] of Object.entries(data)) {
      if (rawValue !== undefined) {
        const val = key === 'items' ? JSON.stringify(rawValue) : rawValue;
        updates.push(`${key} = $${idx++}`);
        params.push(val);
      }
    }
    if (updates.length === 0) throw new Error('No fields');
    updates.push('updated_at = CURRENT_TIMESTAMP');
    if (data.status === 'completed') updates.push('completed_at = CURRENT_TIMESTAMP');
    params.push(id, hotelId);
    await db.tenantQuery(hotelId, `UPDATE restaurant_orders SET ${updates.join(', ')} WHERE id = $${idx++} AND hotel_id = $${idx}`, params);
    await relaySocketEvent(hotelId, 'pipeline', { type: 'restaurant_order_updated', id, status: data.status });
  },

  // Reservations
  async listReservations(hotelId: string, date?: string) {
    const result = await db.tenantQuery(
      hotelId,
      `SELECT rr.*, rt.table_number
       FROM restaurant_reservations rr
       LEFT JOIN restaurant_tables rt ON rr.table_id = rt.id
       WHERE rr.hotel_id = $1${date ? ' AND rr.reservation_date = $2' : ''}
       ORDER BY rr.reservation_date, rr.reservation_time`,
      date ? [hotelId, date] : [hotelId]
    );
    return result.rows;
  },

  async createReservation(hotelId: string, data: any) {
    const result = await db.tenantQuery(
      hotelId,
      `INSERT INTO restaurant_reservations (hotel_id, table_id, guest_id, guest_name, guest_phone, party_size, reservation_date, reservation_time, duration_minutes, special_requests)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id`,
      [hotelId, data.table_id, data.guest_id, data.guest_name, data.guest_phone, data.party_size,
       data.reservation_date, data.reservation_time, data.duration_minutes || 90, data.special_requests]
    );
    return result.rows[0].id;
  },

  async updateReservation(hotelId: string, id: string, data: any) {
    const updates: string[] = [];
    const params: any[] = [];
    let idx = 1;
    for (const [key, value] of Object.entries(data)) {
      if (value !== undefined) { updates.push(`${key} = $${idx++}`); params.push(value); }
    }
    if (updates.length === 0) throw new Error('No fields');
    updates.push('updated_at = CURRENT_TIMESTAMP');
    params.push(id, hotelId);
    await db.tenantQuery(hotelId, `UPDATE restaurant_reservations SET ${updates.join(', ')} WHERE id = $${idx++} AND hotel_id = $${idx}`, params);
  },
};
