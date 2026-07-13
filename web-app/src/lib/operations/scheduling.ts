import { db } from '../db/client';
import { relaySocketEvent } from '../socket/relay';
import { getChildLogger } from '../logger';

const logger = getChildLogger('operations-scheduling');

export const schedulingService = {
  // Schedules
  async listSchedules(hotelId: string, department?: string) {
    const result = await db.tenantQuery(
      hotelId,
      `SELECT ss.*, u.name AS user_name, u.role
       FROM staff_schedules ss
       JOIN users u ON ss.user_id = u.id
       WHERE ss.hotel_id = $1${department ? ' AND ss.department = $2' : ''}
       ORDER BY ss.start_date DESC LIMIT 100`,
      department ? [hotelId, department] : [hotelId]
    );
    return result.rows;
  },

  async createSchedule(hotelId: string, data: any, userId?: string) {
    const result = await db.tenantQuery(
      hotelId,
      `INSERT INTO staff_schedules (hotel_id, user_id, department, schedule_type, start_date, end_date, shift_pattern, notes, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`,
      [hotelId, data.user_id, data.department, data.schedule_type || 'weekly', data.start_date, data.end_date,
       JSON.stringify(data.shift_pattern || []), data.notes, userId || data.created_by],
      userId
    );
    return result.rows[0].id;
  },

  // Availability
  async listAvailability(hotelId: string, userId?: string) {
    const result = await db.tenantQuery(
      hotelId,
      `SELECT sa.*, u.name AS user_name FROM staff_availability sa
       JOIN users u ON sa.user_id = u.id
       WHERE sa.hotel_id = $1${userId ? ' AND sa.user_id = $2' : ''}
       ORDER BY sa.user_id, sa.day_of_week`,
      userId ? [hotelId, userId] : [hotelId]
    );
    return result.rows;
  },

  async setAvailability(hotelId: string, data: any) {
    await db.tenantQuery(
      hotelId,
      `INSERT INTO staff_availability (hotel_id, user_id, day_of_week, start_time, end_time, is_available)
       VALUES ($1,$2,$3,$4,$5,$6)
       ON CONFLICT (id) DO UPDATE SET start_time = $4, end_time = $5, is_available = $6, updated_at = CURRENT_TIMESTAMP`,
      [hotelId, data.user_id, data.day_of_week, data.start_time, data.end_time, data.is_available !== false]
    );
  },

  // Leave
  async listLeave(hotelId: string, status?: string) {
    const result = await db.tenantQuery(
      hotelId,
      `SELECT sl.*, u.name AS user_name, ap.name AS approved_by_name
       FROM staff_leave sl
       JOIN users u ON sl.user_id = u.id
       LEFT JOIN users ap ON sl.approved_by = ap.id
       WHERE sl.hotel_id = $1${status ? ' AND sl.status = $2' : ''}
       ORDER BY sl.start_date DESC LIMIT 100`,
      status ? [hotelId, status] : [hotelId]
    );
    return result.rows;
  },

  async requestLeave(hotelId: string, data: any, userId?: string) {
    const result = await db.tenantQuery(
      hotelId,
      `INSERT INTO staff_leave (hotel_id, user_id, leave_type, start_date, end_date, reason)
       VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`,
      [hotelId, userId || data.user_id, data.leave_type, data.start_date, data.end_date, data.reason],
      userId
    );
    return result.rows[0].id;
  },

  async approveLeave(hotelId: string, id: string, status: string, approvedBy?: string) {
    await db.tenantQuery(
      hotelId,
      `UPDATE staff_leave SET status = $1, approved_by = $2, updated_at = CURRENT_TIMESTAMP WHERE id = $3 AND hotel_id = $4`,
      [status, approvedBy, id, hotelId]
    );
  },

  // Shift Templates
  async listShiftTemplates(hotelId: string) {
    const result = await db.tenantQuery(hotelId, `SELECT * FROM shift_templates WHERE hotel_id = $1 ORDER BY name`, [hotelId]);
    return result.rows;
  },

  async createShiftTemplate(hotelId: string, data: any) {
    const result = await db.tenantQuery(
      hotelId,
      `INSERT INTO shift_templates (hotel_id, name, shift_type, start_time, end_time, break_duration_minutes, color)
       VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`,
      [hotelId, data.name, data.shift_type, data.start_time, data.end_time, data.break_duration_minutes || 30, data.color]
    );
    return result.rows[0].id;
  },

  // Shifts
  async listShifts(hotelId: string, date?: string, userId?: string) {
    const conditions = ['ss.hotel_id = $1'];
    const params: any[] = [hotelId];
    let idx = 2;
    if (date) { conditions.push(`AND ss.shift_date = $${idx++}`); params.push(date); }
    if (userId) { conditions.push(`AND ss.user_id = $${idx++}`); params.push(userId); }

    const result = await db.tenantQuery(
      hotelId,
      `SELECT ss.*, u.name AS user_name, st.name AS template_name
       FROM staff_shifts ss
       JOIN users u ON ss.user_id = u.id
       LEFT JOIN shift_templates st ON ss.shift_template_id = st.id
       WHERE ${conditions.join(' ')}
       ORDER BY ss.shift_date, ss.start_time`,
      params
    );
    return result.rows;
  },

  async createShift(hotelId: string, data: any, userId?: string) {
    const result = await db.tenantQuery(
      hotelId,
      `INSERT INTO staff_shifts (hotel_id, user_id, shift_template_id, shift_date, start_time, end_time, break_duration_minutes, notes, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`,
      [hotelId, data.user_id, data.shift_template_id, data.shift_date, data.start_time, data.end_time,
       data.break_duration_minutes || 30, data.notes, userId || data.created_by],
      userId
    );
    return result.rows[0].id;
  },

  async clockIn(hotelId: string, shiftId: string) {
    await db.tenantQuery(
      hotelId,
      `UPDATE staff_shifts SET clock_in_time = CURRENT_TIMESTAMP, status = 'clocked_in', updated_at = CURRENT_TIMESTAMP WHERE id = $1 AND hotel_id = $2`,
      [shiftId, hotelId]
    );
    await relaySocketEvent(hotelId, 'pipeline', { type: 'staff_clocked_in', shiftId });
  },

  async clockOut(hotelId: string, shiftId: string) {
    await db.tenantQuery(
      hotelId,
      `UPDATE staff_shifts SET clock_out_time = CURRENT_TIMESTAMP, status = 'clocked_out',
       total_hours_worked = EXTRACT(EPOCH FROM (CURRENT_TIMESTAMP - clock_in_time)) / 3600,
       updated_at = CURRENT_TIMESTAMP WHERE id = $1 AND hotel_id = $2`,
      [shiftId, hotelId]
    );
    await relaySocketEvent(hotelId, 'pipeline', { type: 'staff_clocked_out', shiftId });
  },
};
