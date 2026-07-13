import { db } from '../db/client';
import { relaySocketEvent } from '../socket/relay';
import { getChildLogger } from '../logger';

const logger = getChildLogger('operations-spa');

export const spaService = {
  async listTreatments(hotelId: string) {
    const result = await db.tenantQuery(
      hotelId,
      `SELECT * FROM spa_treatments WHERE hotel_id = $1 AND is_active = true ORDER BY category, name`,
      [hotelId]
    );
    return result.rows;
  },

  async createTreatment(hotelId: string, data: any) {
    const result = await db.tenantQuery(
      hotelId,
      `INSERT INTO spa_treatments (hotel_id, name, description, category, duration_minutes, price) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`,
      [hotelId, data.name, data.description, data.category, data.duration_minutes, data.price]
    );
    return result.rows[0].id;
  },

  async listAppointments(hotelId: string, date?: string) {
    const result = await db.tenantQuery(
      hotelId,
      `SELECT sa.*, st.name AS treatment_name, st.duration_minutes AS treatment_duration, g.name AS guest_name, u.name AS therapist_name
       FROM spa_appointments sa
       LEFT JOIN spa_treatments st ON sa.treatment_id = st.id
       LEFT JOIN guests g ON sa.guest_id = g.id
       LEFT JOIN users u ON sa.therapist_id = u.id
       WHERE sa.hotel_id = $1${date ? ' AND sa.appointment_date = $2' : ''}
       ORDER BY sa.appointment_date, sa.appointment_time`,
      date ? [hotelId, date] : [hotelId]
    );
    return result.rows;
  },

  async createAppointment(hotelId: string, data: any) {
    const result = await db.tenantQuery(
      hotelId,
      `INSERT INTO spa_appointments (hotel_id, treatment_id, guest_id, therapist_id, appointment_date, appointment_time, duration_minutes, room_number, notes, total_amount)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id`,
      [hotelId, data.treatment_id, data.guest_id, data.therapist_id, data.appointment_date,
       data.appointment_time, data.duration_minutes, data.room_number, data.notes, data.total_amount || 0]
    );
    const id = result.rows[0].id;
    await relaySocketEvent(hotelId, 'pipeline', { type: 'spa_appointment_created', id });
    logger.info({ id }, 'Spa appointment created');
    return id;
  },

  async updateAppointment(hotelId: string, id: string, data: any) {
    const updates: string[] = [];
    const params: any[] = [];
    let idx = 1;
    for (const [key, value] of Object.entries(data)) {
      if (value !== undefined) { updates.push(`${key} = $${idx++}`); params.push(value); }
    }
    if (updates.length === 0) throw new Error('No fields');
    updates.push('updated_at = CURRENT_TIMESTAMP');
    params.push(id, hotelId);
    await db.tenantQuery(hotelId, `UPDATE spa_appointments SET ${updates.join(', ')} WHERE id = $${idx++} AND hotel_id = $${idx}`, params);
    await relaySocketEvent(hotelId, 'pipeline', { type: 'spa_appointment_updated', id, status: data.status });
  },
};
