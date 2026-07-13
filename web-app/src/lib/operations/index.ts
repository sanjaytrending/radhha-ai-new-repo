import { db } from '../db/client';
import { relaySocketEvent } from '../socket/relay';
import { getChildLogger } from '../logger';

const logger = getChildLogger('operations');

export type CrudTable =
  | 'laundry_requests'
  | 'laundry_inventory'
  | 'lost_found_items'
  | 'restaurant_menus'
  | 'menu_items'
  | 'restaurant_tables'
  | 'restaurant_orders'
  | 'restaurant_reservations'
  | 'spa_treatments'
  | 'spa_appointments'
  | 'spa_memberships'
  | 'airport_transfers'
  | 'vehicles'
  | 'vehicle_bookings'
  | 'vehicle_expenses'
  | 'operations_tasks'
  | 'staff_schedules'
  | 'staff_availability'
  | 'staff_leave'
  | 'staff_skills'
  | 'shift_templates'
  | 'staff_shifts'
  | 'shift_handovers'
  | 'incident_reports'
  | 'asset_categories'
  | 'assets'
  | 'asset_maintenance_logs';

export async function findMany(
  hotelId: string,
  table: CrudTable,
  options: {
    filters?: Record<string, any>;
    orderBy?: string;
    orderDir?: 'ASC' | 'DESC';
    limit?: number;
    joins?: string;
    select?: string;
  } = {}
) {
  const { filters = {}, orderBy = 'created_at', orderDir = 'DESC', limit = 100, joins = '', select = '*' } = options;
  const conditions: string[] = [`${table}.hotel_id = $1`];
  const params: any[] = [hotelId];
  let idx = 2;

  for (const [key, value] of Object.entries(filters)) {
    if (value !== undefined && value !== null && value !== '') {
      conditions.push(`AND ${table}.${key} = $${idx}`);
      params.push(value);
      idx++;
    }
  }

  const query = `
    SELECT ${select}
    FROM ${table} ${joins}
    WHERE ${conditions.join(' ')}
    ORDER BY ${orderBy} ${orderDir}
    LIMIT ${limit}
  `;

  const result = await db.tenantQuery(hotelId, query, params);
  return result.rows;
}

export async function findById(
  hotelId: string,
  table: CrudTable,
  id: string,
  select: string = '*'
) {
  const result = await db.tenantQuery(
    hotelId,
    `SELECT ${select} FROM ${table} WHERE id = $1 AND hotel_id = $2`,
    [id, hotelId]
  );
  return result.rows[0] || null;
}

export async function createRecord(
  hotelId: string,
  table: CrudTable,
  data: Record<string, any>,
  userId?: string
): Promise<string> {
  const keys = Object.keys(data);
  const values = Object.values(data);
  const placeholders = values.map((_, i) => `$${i + 1}`).join(', ');
  const columns = keys.join(', ');

  const result = await db.tenantQuery(
    hotelId,
    `INSERT INTO ${table} (hotel_id, ${columns}) VALUES ($1, ${placeholders}) RETURNING id`,
    [hotelId, ...values],
    userId
  );

  const id = result.rows[0].id;

  await relaySocketEvent(hotelId, 'pipeline', {
    type: `${table}_created`,
    [table.endsWith('s') ? table.slice(0, -1) : table]: { id, ...data },
  });

  logger.info({ table, id }, `Record created in ${table}`);
  return id;
}

export async function updateRecord(
  hotelId: string,
  table: CrudTable,
  id: string,
  data: Record<string, any>,
  userId?: string
): Promise<void> {
  const keys = Object.keys(data);
  const setClauses = keys.map((key, i) => `${key} = $${i + 1}`).join(', ');
  const values = Object.values(data);

  values.push(id, hotelId);

  await db.tenantQuery(
    hotelId,
    `UPDATE ${table} SET ${setClauses}, updated_at = CURRENT_TIMESTAMP WHERE id = $${keys.length + 1} AND hotel_id = $${keys.length + 2}`,
    [...values],
    userId
  );

  await relaySocketEvent(hotelId, 'pipeline', {
    type: `${table}_updated`,
    id,
    ...data,
  });

  logger.info({ table, id }, `Record updated in ${table}`);
}

export async function deleteRecord(
  hotelId: string,
  table: CrudTable,
  id: string,
  userId?: string
): Promise<void> {
  await db.tenantQuery(
    hotelId,
    `DELETE FROM ${table} WHERE id = $1 AND hotel_id = $2`,
    [id, hotelId],
    userId
  );

  await relaySocketEvent(hotelId, 'pipeline', {
    type: `${table}_deleted`,
    id,
  });

  logger.info({ table, id }, `Record deleted from ${table}`);
}

export async function staffList(hotelId: string, department?: string) {
  let query = `
    SELECT u.id, u.name, u.email, u.role,
      COALESCE(s.department, 'operations') as department
    FROM users u
    LEFT JOIN (
      SELECT user_id, department FROM staff_skills
      UNION
      SELECT user_id, department FROM staff_schedules
    ) s ON u.id = s.user_id
    WHERE u.hotel_id = $1 AND u.role IN ('Staff', 'Manager', 'Hotel Admin')
  `;
  const params: any[] = [hotelId];

  if (department) {
    query += ` AND s.department = $2`;
    params.push(department);
  }

  query += ` ORDER BY u.name`;

  const result = await db.tenantQuery(hotelId, query, params);
  return result.rows;
}
