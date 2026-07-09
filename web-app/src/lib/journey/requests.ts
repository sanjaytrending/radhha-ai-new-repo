import { db } from '../db/client';
import { relaySocketEvent } from '../socket/relay';
import { getChildLogger } from '../logger';

const logger = getChildLogger('guest-requests');

export async function createHousekeepingTask(
  hotelId: string,
  conversationId: string,
  guestId: string,
  roomId: string,
  taskType: string,
  notes: string
): Promise<string> {
  logger.info({ hotelId, guestId, roomId, taskType }, 'Creating housekeeping task');

  const result = await db.tenantQuery(
    hotelId,
    `INSERT INTO housekeeping_tasks (hotel_id, room_id, guest_id, conversation_id, task_type, priority, status, notes)
     VALUES ($1, $2, $3, $4, $5, 'medium', 'pending', $6)
     RETURNING id`,
    [hotelId, roomId, guestId, conversationId, taskType, notes]
  );

  const taskId = result.rows[0].id;

  await relaySocketEvent(hotelId, 'pipeline', {
    type: 'housekeeping_task_created',
    taskId,
    roomId,
    taskType,
    guestId,
  });

  logger.info({ taskId }, 'Housekeeping task created');
  return taskId;
}

export async function createMaintenanceTicket(
  hotelId: string,
  conversationId: string,
  guestId: string,
  roomId: string,
  category: string,
  description: string,
  priority: string = 'medium'
): Promise<string> {
  logger.info({ hotelId, guestId, roomId, category, priority }, 'Creating maintenance ticket');

  const result = await db.tenantQuery(
    hotelId,
    `INSERT INTO maintenance_tickets (hotel_id, guest_id, conversation_id, room_id, title, description, category, priority, status)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'open')
     RETURNING id`,
    [hotelId, guestId, conversationId, roomId, `${category} issue - Room ${roomId}`, description, category, priority]
  );

  const ticketId = result.rows[0].id;

  const staffQuery = `
    SELECT user_id FROM staff
    WHERE hotel_id = $1 AND status = 'online'
    ORDER BY active_conversation_count ASC
    LIMIT 1
  `;
  const staffRes = await db.tenantQuery(hotelId, staffQuery, [hotelId]);

  if (staffRes.rowCount && staffRes.rowCount > 0) {
    const assignedTo = staffRes.rows[0].user_id;
    await db.tenantQuery(
      hotelId,
      `UPDATE maintenance_tickets SET assigned_to = $1, status = 'assigned' WHERE id = $2`,
      [assignedTo, ticketId]
    );
  }

  await relaySocketEvent(hotelId, 'pipeline', {
    type: 'maintenance_ticket_created',
    ticketId,
    roomId,
    category,
    priority,
  });

  logger.info({ ticketId }, 'Maintenance ticket created');
  return ticketId;
}

export async function createRestaurantBooking(
  hotelId: string,
  conversationId: string,
  guestId: string,
  date: string,
  time: string,
  partySize: number,
  preferences: string
): Promise<string> {
  logger.info({ hotelId, guestId, date, time, partySize }, 'Creating restaurant booking');

  const result = await db.tenantQuery(
    hotelId,
    `INSERT INTO maintenance_tickets (hotel_id, guest_id, conversation_id, room_id, title, description, category, priority, status)
     VALUES ($1, $2, $3, NULL, $4, $5, 'other', 'medium', 'open')
     RETURNING id`,
    [
      hotelId,
      guestId,
      conversationId,
      `Restaurant Booking - ${date} ${time}`,
      `Party of ${partySize}${preferences ? `. Preferences: ${preferences}` : ''}`,
    ]
  );

  const bookingId = result.rows[0].id;

  await relaySocketEvent(hotelId, 'pipeline', {
    type: 'restaurant_booking_created',
    bookingId,
    date,
    time,
    partySize,
    guestId,
  });

  logger.info({ bookingId }, 'Restaurant booking placeholder created');
  return bookingId;
}

export async function createSpaBooking(
  hotelId: string,
  conversationId: string,
  guestId: string,
  treatmentType: string,
  date: string,
  time: string
): Promise<string> {
  logger.info({ hotelId, guestId, treatmentType, date, time }, 'Creating spa booking');

  const result = await db.tenantQuery(
    hotelId,
    `INSERT INTO maintenance_tickets (hotel_id, guest_id, conversation_id, room_id, title, description, category, priority, status)
     VALUES ($1, $2, $3, NULL, $4, $5, 'other', 'medium', 'open')
     RETURNING id`,
    [
      hotelId,
      guestId,
      conversationId,
      `Spa Appointment - ${treatmentType}`,
      `Treatment: ${treatmentType} on ${date} at ${time}`,
    ]
  );

  const bookingId = result.rows[0].id;

  await relaySocketEvent(hotelId, 'pipeline', {
    type: 'spa_booking_created',
    bookingId,
    treatmentType,
    date,
    time,
    guestId,
  });

  logger.info({ bookingId }, 'Spa booking placeholder created');
  return bookingId;
}

export async function updateTaskStatus(
  taskId: string,
  table: 'housekeeping_tasks' | 'maintenance_tickets',
  status: string,
  resolution?: string
): Promise<void> {
  const lookupRes = await db.query(
    `SELECT hotel_id FROM ${table} WHERE id = $1`,
    [taskId]
  );
  if (lookupRes.rowCount === 0) throw new Error(`${table} ${taskId} not found`);
  const hotelId = lookupRes.rows[0].hotel_id;

  const now = new Date().toISOString();
  const isCompleted = status === 'completed' || status === 'resolved' || status === 'closed';

  if (table === 'housekeeping_tasks') {
    await db.tenantQuery(
      hotelId,
      `UPDATE housekeeping_tasks
       SET status = $1, notes = COALESCE($2, notes), guest_notified = TRUE,
           completed_at = $3::TIMESTAMPTZ, updated_at = CURRENT_TIMESTAMP
       WHERE id = $4`,
      [status, resolution || null, isCompleted ? now : null, taskId]
    );
  } else {
    await db.tenantQuery(
      hotelId,
      `UPDATE maintenance_tickets
       SET status = $1, resolution_notes = COALESCE($2, resolution_notes), guest_notified = TRUE,
           resolved_at = $3::TIMESTAMPTZ, updated_at = CURRENT_TIMESTAMP
       WHERE id = $4`,
      [status, resolution || null, isCompleted ? now : null, taskId]
    );
  }

  await relaySocketEvent(hotelId, 'pipeline', {
    type: `${table}_updated`,
    taskId,
    status,
  });

  logger.info(`${table} ${taskId} updated to ${status}`);
}
