import { db } from '../db/client';
import { relaySocketEvent } from '../socket/relay';
import { getChildLogger } from '../logger';

const logger = getChildLogger('operations-incidents');

export const incidentsService = {
  async list(hotelId: string, filters?: { status?: string; severity?: string; incident_type?: string }) {
    const conditions = ['ir.hotel_id = $1'];
    const params: any[] = [hotelId];
    let idx = 2;
    if (filters?.status) { conditions.push(`AND ir.status = $${idx++}`); params.push(filters.status); }
    if (filters?.severity) { conditions.push(`AND ir.severity = $${idx++}`); params.push(filters.severity); }
    if (filters?.incident_type) { conditions.push(`AND ir.incident_type = $${idx++}`); params.push(filters.incident_type); }

    const result = await db.tenantQuery(
      hotelId,
      `SELECT ir.*, r.room_number, g.name AS guest_name, u.name AS reported_by_name, ua.name AS assigned_to_name
       FROM incident_reports ir
       LEFT JOIN rooms r ON ir.room_id = r.id
       LEFT JOIN guests g ON ir.guest_id = g.id
       LEFT JOIN users u ON ir.reported_by = u.id
       LEFT JOIN users ua ON ir.assigned_to = ua.id
       WHERE ${conditions.join(' ')}
       ORDER BY
         CASE ir.severity WHEN 'emergency' THEN 1 WHEN 'critical' THEN 2 WHEN 'high' THEN 3 WHEN 'medium' THEN 4 WHEN 'low' THEN 5 END,
         ir.created_at DESC
       LIMIT 100`,
      params
    );
    return result.rows;
  },

  async get(hotelId: string, id: string) {
    const result = await db.tenantQuery(
      hotelId,
      `SELECT ir.*, r.room_number, g.name AS guest_name, u.name AS reported_by_name, ua.name AS assigned_to_name
       FROM incident_reports ir
       LEFT JOIN rooms r ON ir.room_id = r.id
       LEFT JOIN guests g ON ir.guest_id = g.id
       LEFT JOIN users u ON ir.reported_by = u.id
       LEFT JOIN users ua ON ir.assigned_to = ua.id
       WHERE ir.id = $1 AND ir.hotel_id = $2`,
      [id, hotelId]
    );
    return result.rows[0] || null;
  },

  async create(hotelId: string, data: any, userId?: string) {
    const result = await db.tenantQuery(
      hotelId,
      `INSERT INTO incident_reports (hotel_id, incident_type, severity, title, description, location, room_id, guest_id, reported_by, assigned_to, witnesses, evidence, photos)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING id`,
      [hotelId, data.incident_type, data.severity || 'medium', data.title, data.description, data.location,
       data.room_id, data.guest_id, userId || data.reported_by, data.assigned_to,
       JSON.stringify(data.witnesses || []), JSON.stringify(data.evidence || []), JSON.stringify(data.photos || [])],
      userId
    );
    const id = result.rows[0].id;
    await relaySocketEvent(hotelId, 'pipeline', { type: 'incident_reported', id, severity: data.severity, incident_type: data.incident_type });
    logger.info({ id, severity: data.severity }, 'Incident report created');
    return id;
  },

  async update(hotelId: string, id: string, data: any, userId?: string) {
    const updates: string[] = [];
    const params: any[] = [];
    let idx = 1;
    for (const [key, value] of Object.entries(data)) {
      if (value !== undefined) {
        if (['witnesses', 'evidence', 'photos', 'videos', 'documents'].includes(key)) {
          updates.push(`${key} = $${idx++}`);
          params.push(JSON.stringify(value));
        } else {
          updates.push(`${key} = $${idx++}`);
          params.push(value);
        }
      }
    }
    if (updates.length === 0) throw new Error('No fields');
    if (data.status === 'resolved') { updates.push(`resolved_at = $${idx++}`); params.push(new Date().toISOString()); }
    if (data.status === 'closed') { updates.push(`closed_at = $${idx++}`); params.push(new Date().toISOString()); }
    updates.push('updated_at = CURRENT_TIMESTAMP');
    params.push(id, hotelId);
    await db.tenantQuery(hotelId, `UPDATE incident_reports SET ${updates.join(', ')} WHERE id = $${idx++} AND hotel_id = $${idx}`, params, userId);
    await relaySocketEvent(hotelId, 'pipeline', { type: 'incident_updated', id, status: data.status });
    logger.info({ id, status: data.status }, 'Incident report updated');
  },
};
