import { db } from '../db/client';
import { sendWhatsAppMessage } from './api';
import { getChildLogger } from '../logger';

const logger = getChildLogger('whatsapp-ops');

export interface OpsRequest {
  hotelId: string;
  conversationId: string;
  guestId: string;
  guestPhone: string;
  guestName: string;
  roomNumber: string;
  intent: string;
  parameters: Record<string, any>;
}

// Route operations requests from WhatsApp to the right service
export async function handleOperationsRequest(request: OpsRequest): Promise<string> {
  const { hotelId, conversationId, guestId, guestPhone, guestName, roomNumber, intent, parameters } = request;

  switch (intent) {
    case 'housekeeping':
      return handleHousekeepingRequest(hotelId, conversationId, guestId, guestPhone, guestName, roomNumber, parameters);
    case 'maintenance':
      return handleMaintenanceRequest(hotelId, conversationId, guestId, guestPhone, guestName, roomNumber, parameters);
    case 'laundry':
      return handleLaundryRequest(hotelId, conversationId, guestId, guestPhone, guestName, roomNumber, parameters);
    case 'restaurant':
      return handleRestaurantRequest(hotelId, conversationId, guestId, guestPhone, guestName, roomNumber, parameters);
    case 'spa':
      return handleSpaRequest(hotelId, conversationId, guestId, guestPhone, guestName, roomNumber, parameters);
    case 'transfer':
      return handleTransferRequest(hotelId, conversationId, guestId, guestPhone, guestName, roomNumber, parameters);
    case 'lost_found':
      return handleLostFoundRequest(hotelId, conversationId, guestId, guestPhone, guestName, roomNumber, parameters);
    default:
      return 'I can help you with housekeeping, maintenance, laundry, restaurant bookings, spa appointments, airport transfers, or lost & found. What do you need?';
  }
}

async function handleHousekeepingRequest(
  hotelId: string, conversationId: string, guestId: string, guestPhone: string,
  guestName: string, roomNumber: string, params: Record<string, any>
): Promise<string> {
  const roomRes = await db.tenantQuery(hotelId, `SELECT id FROM rooms WHERE room_number = $1 AND hotel_id = $2 LIMIT 1`, [roomNumber, hotelId]);
  if (roomRes.rowCount === 0) return `I couldn't find room ${roomNumber}. Please check with reception.`;

  const roomId = roomRes.rows[0].id;
  const taskType = params.task_type || 'cleaning';
  const notes = params.notes || '';

  await db.tenantQuery(
    hotelId,
    `INSERT INTO housekeeping_tasks (hotel_id, room_id, guest_id, conversation_id, task_type, priority, status, notes)
     VALUES ($1, $2, $3, $4, $5, 'medium', 'pending', $6)`,
    [hotelId, roomId, guestId, conversationId, taskType, notes]
  );

  const replies: Record<string, string> = {
    cleaning: `I've requested cleaning for your room. Our housekeeping team will attend to it shortly.`,
    towels: `I've requested fresh towels for your room. They'll be delivered soon.`,
    toiletries: `I've requested toiletries for your room. They'll be delivered shortly.`,
    maintenance: `I've logged your maintenance request. Our technician will be notified.`,
  };
  return replies[taskType] || `Your housekeeping request has been noted. We'll take care of it right away.`;
}

async function handleMaintenanceRequest(
  hotelId: string, _conversationId: string, guestId: string, _guestPhone: string,
  _guestName: string, roomNumber: string, params: Record<string, any>
): Promise<string> {
  const roomRes = await db.tenantQuery(hotelId, `SELECT id FROM rooms WHERE room_number = $1 AND hotel_id = $2 LIMIT 1`, [roomNumber, hotelId]);
  const roomId = roomRes.rowCount ? roomRes.rows[0].id : null;

  const description = params.description || 'Issue reported via WhatsApp';
  const category = params.category || 'other';

  await db.tenantQuery(
    hotelId,
    `INSERT INTO maintenance_tickets (hotel_id, guest_id, room_id, title, description, category, priority, status)
     VALUES ($1, $2, $3, $4, $5, $6, 'medium', 'open')`,
    [hotelId, guestId, roomId, `${category} issue - Room ${roomNumber}`, description, category]
  );

  return `I've reported the maintenance issue. A technician will be assigned to look into it. For urgent issues, please contact reception directly.`;
}

async function handleLaundryRequest(
  hotelId: string, _conversationId: string, guestId: string, _guestPhone: string,
  _guestName: string, _roomNumber: string, params: Record<string, any>
): Promise<string> {
  await db.tenantQuery(
    hotelId,
    `INSERT INTO laundry_requests (hotel_id, guest_id, request_type, service_type, items, total_items, special_instructions)
     VALUES ($1, $2, 'guest_laundry', $3, $4, $5, $6)`,
    [hotelId, guestId, params.service_type || 'wash_fold',
     JSON.stringify((params.items || '').split(',').map((i: string) => ({ name: i.trim() }))),
     params.item_count || 0, params.instructions || '']
  );

  return `I've placed your laundry request. We'll collect it from your room shortly.`;
}

async function handleRestaurantRequest(
  hotelId: string, _conversationId: string, guestId: string, _guestPhone: string,
  guestName: string, _roomNumber: string, params: Record<string, any>
): Promise<string> {
  await db.tenantQuery(
    hotelId,
    `INSERT INTO restaurant_reservations (hotel_id, guest_id, guest_name, party_size, reservation_date, reservation_time, special_requests)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [hotelId, guestId, guestName, params.party_size || 2, params.date, params.time, params.requests || '']
  );

  return `Your restaurant reservation for ${params.party_size || 2} on ${params.date} at ${params.time} is confirmed.`;
}

async function handleSpaRequest(
  hotelId: string, _conversationId: string, guestId: string, _guestPhone: string,
  _guestName: string, _roomNumber: string, params: Record<string, any>
): Promise<string> {
  const treatmentRes = await db.tenantQuery(
    hotelId,
    `SELECT id, duration_minutes, price FROM spa_treatments WHERE LOWER(name) LIKE $1 AND hotel_id = $2 AND is_active = true LIMIT 1`,
    [`%${params.treatment?.toLowerCase() || ''}%`, hotelId]
  );

  if (treatmentRes.rowCount === 0) {
    return `I couldn't find that treatment. Please visit the spa desk for our full menu.`;
  }

  const treatment = treatmentRes.rows[0];
  await db.tenantQuery(
    hotelId,
    `INSERT INTO spa_appointments (hotel_id, treatment_id, guest_id, appointment_date, appointment_time, duration_minutes, total_amount)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [hotelId, treatment.id, guestId, params.date, params.time, treatment.duration_minutes, treatment.price]
  );

  return `Your spa appointment for ${params.treatment} on ${params.date} at ${params.time} is confirmed. See you at the spa!`;
}

async function handleTransferRequest(
  hotelId: string, _conversationId: string, guestId: string, _guestPhone: string,
  _guestName: string, _roomNumber: string, params: Record<string, any>
): Promise<string> {
  await db.tenantQuery(
    hotelId,
    `INSERT INTO airport_transfers (hotel_id, guest_id, transfer_type, flight_number, arrival_time, passenger_count, luggage_count)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [hotelId, guestId, params.transfer_type || 'pickup', params.flight_number,
     params.arrival_time, params.passenger_count || 1, params.luggage_count || 1]
  );

  return `Your airport transfer has been arranged. Our driver will meet you at the airport.`;
}

async function handleLostFoundRequest(
  hotelId: string, _conversationId: string, guestId: string, _guestPhone: string,
  _guestName: string, _roomNumber: string, params: Record<string, any>
): Promise<string> {
  await db.tenantQuery(
    hotelId,
    `INSERT INTO lost_found_items (hotel_id, item_name, category, description, guest_id, status)
     VALUES ($1, $2, $3, $4, $5, 'found')`,
    [hotelId, params.item_name, params.category || 'other', params.description || '', guestId]
  );

  return `We've logged your lost item. Our team will check and get back to you.`;
}
