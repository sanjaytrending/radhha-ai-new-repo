import { db } from '../db/client';
import { relaySocketEvent } from '../socket/relay';
import { getChildLogger } from '../logger';

const logger = getChildLogger('operations-tasks');

export const operationsTasksService = {
  async list(hotelId: string, filters?: { status?: string; department?: string; assigned_to?: string }) {
    const conditions = ['ot.hotel_id = $1'];
    const params: any[] = [hotelId];
    let idx = 2;
    if (filters?.status) { conditions.push(`AND ot.status = $${idx++}`); params.push(filters.status); }
    if (filters?.department) { conditions.push(`AND ot.department = $${idx++}`); params.push(filters.department); }
    if (filters?.assigned_to) { conditions.push(`AND ot.assigned_to = $${idx++}`); params.push(filters.assigned_to); }

    const result = await db.tenantQuery(
      hotelId,
      `SELECT ot.*, u.name AS assigned_name, uc.name AS created_by_name
       FROM operations_tasks ot
       LEFT JOIN users u ON ot.assigned_to = u.id
       LEFT JOIN users uc ON ot.created_by = uc.id
       WHERE ${conditions.join(' ')}
       ORDER BY
         CASE ot.priority WHEN 'critical' THEN 1 WHEN 'urgent' THEN 2 WHEN 'high' THEN 3 WHEN 'medium' THEN 4 WHEN 'low' THEN 5 END,
         ot.created_at DESC
       LIMIT 100`,
      params
    );
    return result.rows;
  },

  async get(hotelId: string, id: string) {
    const result = await db.tenantQuery(
      hotelId,
      `SELECT ot.*, u.name AS assigned_name, uc.name AS created_by_name, uv.name AS verified_by_name
       FROM operations_tasks ot
       LEFT JOIN users u ON ot.assigned_to = u.id
       LEFT JOIN users uc ON ot.created_by = uc.id
       LEFT JOIN users uv ON ot.verified_by = uv.id
       WHERE ot.id = $1 AND ot.hotel_id = $2`,
      [id, hotelId]
    );
    return result.rows[0] || null;
  },

  async create(hotelId: string, data: any, userId?: string) {
    const result = await db.tenantQuery(
      hotelId,
      `INSERT INTO operations_tasks (hotel_id, title, description, department, task_type, priority, status, assigned_to, assigned_by, due_date, estimated_duration_minutes, location, is_recurring, recurring_config, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) RETURNING id`,
      [hotelId, data.title, data.description, data.department, data.task_type, data.priority || 'medium',
       data.status || 'pending', data.assigned_to, userId || data.assigned_by, data.due_date,
       data.estimated_duration_minutes, data.location, data.is_recurring || false,
       JSON.stringify(data.recurring_config || {}), userId || data.created_by],
      userId
    );
    const id = result.rows[0].id;
    await relaySocketEvent(hotelId, 'pipeline', { type: 'operations_task_created', id, title: data.title, department: data.department });
    logger.info({ id }, 'Operations task created');
    return id;
  },

  async update(hotelId: string, id: string, data: any, userId?: string) {
    const updates: string[] = [];
    const params: any[] = [];
    let idx = 1;
    for (const [key, value] of Object.entries(data)) {
      if (value !== undefined) {
        if (key === 'dependencies' || key === 'comments' || key === 'attachments' || key === 'recurring_config') {
          updates.push(`${key} = $${idx++}`);
          params.push(JSON.stringify(value));
        } else {
          updates.push(`${key} = $${idx++}`);
          params.push(value);
        }
      }
    }
    if (updates.length === 0) throw new Error('No fields to update');
    if (data.status === 'completed') { updates.push(`completed_at = $${idx++}`); params.push(new Date().toISOString()); }
    if (data.status === 'verified') { updates.push(`verified_at = $${idx++}, verified_by = $${idx++}`); params.push(new Date().toISOString()); params.push(userId); }
    updates.push('updated_at = CURRENT_TIMESTAMP');
    params.push(id, hotelId);
    await db.tenantQuery(hotelId, `UPDATE operations_tasks SET ${updates.join(', ')} WHERE id = $${idx++} AND hotel_id = $${idx}`, params, userId);
    await relaySocketEvent(hotelId, 'pipeline', { type: 'operations_task_updated', id, status: data.status });
    logger.info({ id, status: data.status }, 'Operations task updated');
  },
};
