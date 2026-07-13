import { db } from '../db/client';
import { relaySocketEvent } from '../socket/relay';
import { getChildLogger } from '../logger';

const logger = getChildLogger('operations-transport');

export const transportService = {
  // Airport Transfers
  async listTransfers(hotelId: string, status?: string) {
    const result = await db.tenantQuery(
      hotelId,
      `SELECT at.*, g.name AS guest_name, u.name AS driver_name, v.vehicle_name, v.license_plate
       FROM airport_transfers at
       LEFT JOIN guests g ON at.guest_id = g.id
       LEFT JOIN users u ON at.driver_id = u.id
       LEFT JOIN vehicles v ON at.vehicle_id = v.id
       WHERE at.hotel_id = $1${status ? ' AND at.status = $2' : ''}
       ORDER BY at.arrival_time NULLS LAST, at.created_at DESC LIMIT 100`,
      status ? [hotelId, status] : [hotelId]
    );
    return result.rows;
  },

  async createTransfer(hotelId: string, data: any) {
    const result = await db.tenantQuery(
      hotelId,
      `INSERT INTO airport_transfers (hotel_id, booking_id, guest_id, transfer_type, flight_number, airline, arrival_time, departure_time, pickup_location, dropoff_location, passenger_count, luggage_count, special_requirements, notes)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) RETURNING id`,
      [hotelId, data.booking_id, data.guest_id, data.transfer_type, data.flight_number, data.airline,
       data.arrival_time, data.departure_time, data.pickup_location || 'Airport', data.dropoff_location,
       data.passenger_count || 1, data.luggage_count || 1, data.special_requirements, data.notes]
    );
    const id = result.rows[0].id;
    await relaySocketEvent(hotelId, 'pipeline', { type: 'airport_transfer_created', id });
    logger.info({ id }, 'Airport transfer created');
    return id;
  },

  async updateTransfer(hotelId: string, id: string, data: any) {
    const updates: string[] = [];
    const params: any[] = [];
    let idx = 1;
    for (const [key, value] of Object.entries(data)) {
      if (value !== undefined) { updates.push(`${key} = $${idx++}`); params.push(value); }
    }
    if (updates.length === 0) throw new Error('No fields');
    updates.push('updated_at = CURRENT_TIMESTAMP');
    params.push(id, hotelId);
    await db.tenantQuery(hotelId, `UPDATE airport_transfers SET ${updates.join(', ')} WHERE id = $${idx++} AND hotel_id = $${idx}`, params);
    await relaySocketEvent(hotelId, 'pipeline', { type: 'airport_transfer_updated', id, status: data.status });
  },

  // Vehicles
  async listVehicles(hotelId: string) {
    const result = await db.tenantQuery(hotelId, `SELECT * FROM vehicles WHERE hotel_id = $1 AND is_active = true ORDER BY vehicle_name`, [hotelId]);
    return result.rows;
  },

  async createVehicle(hotelId: string, data: any) {
    const result = await db.tenantQuery(
      hotelId,
      `INSERT INTO vehicles (hotel_id, vehicle_name, make, model, year, license_plate, vin, vehicle_type, capacity, color, fuel_type, insurance_expiry, registration_expiry, purchase_date, purchase_price, vendor, notes)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17) RETURNING id`,
      [hotelId, data.vehicle_name, data.make, data.model, data.year, data.license_plate, data.vin,
       data.vehicle_type, data.capacity || 4, data.color, data.fuel_type, data.insurance_expiry,
       data.registration_expiry, data.purchase_date, data.purchase_price, data.vendor, data.notes]
    );
    return result.rows[0].id;
  },

  async updateVehicle(hotelId: string, id: string, data: any) {
    const updates: string[] = [];
    const params: any[] = [];
    let idx = 1;
    for (const [key, value] of Object.entries(data)) {
      if (value !== undefined) { updates.push(`${key} = $${idx++}`); params.push(value); }
    }
    if (updates.length === 0) throw new Error('No fields');
    updates.push('updated_at = CURRENT_TIMESTAMP');
    params.push(id, hotelId);
    await db.tenantQuery(hotelId, `UPDATE vehicles SET ${updates.join(', ')} WHERE id = $${idx++} AND hotel_id = $${idx}`, params);
  },

  // Vehicle Bookings
  async listVehicleBookings(hotelId: string) {
    const result = await db.tenantQuery(
      hotelId,
      `SELECT vb.*, v.vehicle_name, v.license_plate, u.name AS driver_name
       FROM vehicle_bookings vb
       LEFT JOIN vehicles v ON vb.vehicle_id = v.id
       LEFT JOIN users u ON vb.driver_id = u.id
       WHERE vb.hotel_id = $1 ORDER BY vb.start_time DESC LIMIT 100`,
      [hotelId]
    );
    return result.rows;
  },

  async createVehicleBooking(hotelId: string, data: any) {
    const result = await db.tenantQuery(
      hotelId,
      `INSERT INTO vehicle_bookings (hotel_id, vehicle_id, driver_id, guest_id, booking_type, start_time, end_time, pickup_location, dropoff_location, notes)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id`,
      [hotelId, data.vehicle_id, data.driver_id, data.guest_id, data.booking_type, data.start_time,
       data.end_time, data.pickup_location, data.dropoff_location, data.notes]
    );
    return result.rows[0].id;
  },
};
