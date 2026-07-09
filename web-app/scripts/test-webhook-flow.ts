import fs from 'fs';
import path from 'path';
import { createHmac } from 'crypto';

function loadEnv() {
  const envPath = path.join(process.cwd(), '.env');
  if (fs.existsSync(envPath)) {
    const content = fs.readFileSync(envPath, 'utf8');
    content.split('\n').forEach((line) => {
      const match = line.match(/^\s*([\w.-]+)\s*=\s*(.*)?\s*$/);
      if (match) {
        const key = match[1];
        let value = match[2] || '';
        if (value.startsWith('"') && value.endsWith('"')) value = value.substring(1, value.length - 1);
        if (value.startsWith("'") && value.endsWith("'")) value = value.substring(1, value.length - 1);
        process.env[key] = value;
      }
    });
  }
}

loadEnv();

async function runTest() {
  console.log('=== STARTING WEBHOOK FLOW INTEGRATION TEST ===');
  
  // Dynamically import engine and db client AFTER loading env
  const { processInboundWebhook } = await import('../src/lib/channel-manager/engine');
  const { db } = await import('../src/lib/db/client');
  
  // Resolve a hotel anonymously (hotels table allows anonymous select)
  const hotelRes = await db.query('SELECT id FROM hotels LIMIT 1');
  if (hotelRes.rowCount === 0) {
    console.error('Test Failed: No hotels exist in the database. Please seed first.');
    process.exit(1);
  }
  const hotelId = hotelRes.rows[0].id;
  console.log(`Resolved hotel: ${hotelId}`);

  let roomTypeId: string = '';
  let roomTypeName: string = '';

  // Phase 1: Setup within transaction (committed immediately after block finishes)
  console.log('Running setup transaction...');
  await db.tenantTransaction(hotelId, async (client) => {
    // Resolve room type
    const roomTypeRes = await client.query('SELECT id, name FROM room_types LIMIT 1');

    if (roomTypeRes.rows && roomTypeRes.rows.length > 0) {
      roomTypeId = roomTypeRes.rows[0].id;
      roomTypeName = roomTypeRes.rows[0].name;
    } else {
      console.log('No room types found, inserting a mock room type...');
      const insertRt = await client.query(
        `INSERT INTO room_types (hotel_id, name, capacity, base_price)
         VALUES ($1, 'Mock Deluxe Room', 2, 3000.00)
         RETURNING id`,
        [hotelId]
      );
      roomTypeId = insertRt.rows[0].id;
      roomTypeName = 'Mock Deluxe Room';
    }

    // Ensure a room is configured under this type
    const roomRes = await client.query('SELECT id FROM rooms WHERE room_type_id = $1 LIMIT 1', [roomTypeId]);
    if (roomRes.rows.length === 0) {
      console.log('Inserting dummy room for vacancy matching...');
      await client.query(
        `INSERT INTO rooms (hotel_id, room_type_id, room_number, bed_type, capacity, base_price, status)
         VALUES ($1, $2, '999', 'King Bed', 2, 2000.00, 'available')`,
        [hotelId, roomTypeId]
      );
    }

    // Cleanup previous test bookings to make the test repeatable
    await client.query(
      `DELETE FROM bookings 
       WHERE id IN (
         SELECT booking_id 
         FROM channel_bookings 
         WHERE ota_booking_id LIKE 'test_ota_id_%'
       )`
    );
    await client.query(
      `DELETE FROM channel_bookings WHERE ota_booking_id LIKE 'test_ota_id_%'`
    );

    // Setup connection mapping
    console.log('Setting up channel connection and rate plan mapping...');
    await client.query(
      `INSERT INTO channel_connections (hotel_id, provider, is_active, property_id, webhook_secret)
       VALUES ($1, 'booking_com', true, '123456', 'test_secret')
       ON CONFLICT (hotel_id, provider) DO UPDATE SET is_active = true, property_id = '123456', webhook_secret = 'test_secret'`,
      [hotelId]
    );

    await client.query(
      `INSERT INTO channel_rate_plans (hotel_id, room_type_id, provider, ota_room_type_id, ota_rate_plan_id, is_active)
       VALUES ($1, $2, 'booking_com', 'deluxe_double_ota', 'standard_rate_ota', true)
       ON CONFLICT (hotel_id, room_type_id, provider) DO UPDATE SET ota_room_type_id = 'deluxe_double_ota', ota_rate_plan_id = 'standard_rate_ota', is_active = true`,
      [hotelId, roomTypeId]
    );
  });

  console.log(`Resolved room type: ${roomTypeName} (${roomTypeId})`);
  console.log('Setup committed successfully!');

  // Phase 2: Ingest webhook outside setup transaction (to allow engine to see connection)
  const payload = {
    property_id: '123456',
    event: 'reservation.new',
    reservation: {
      id: `test_ota_id_${Date.now()}`,
      confirmation_number: 'BC-TEST-CONFM',
      guest_name: 'Sanjay Kumar',
      guest_email: 'sanjay.testing@gmail.com',
      guest_phone: '+919999988888',
      checkin: '2026-07-20',
      checkout: '2026-07-22',
      room_id: 'deluxe_double_ota',
      number_of_rooms: 1,
      number_of_guests: 2,
      total_price: '5000.00',
      currency: 'INR',
      special_requests: 'High floor preference'
    }
  };

  const bodyString = JSON.stringify(payload);
  const signature = createHmac('sha256', 'test_secret').update(bodyString).digest('hex');

  const headers = {
    'content-type': 'application/json',
    'x-booking-signature': signature
  };

  console.log('Triggering processInboundWebhook...');
  const result = await processInboundWebhook('booking_com', headers, bodyString);
  console.log('Result:', result);

  if (!result.success) {
    console.error(`Webhook ingestion returned failure: ${result.reason}`);
    process.exit(1);
  }

  // Give background outbound sync a moment to execute and write sync jobs
  console.log('Waiting for background outbound sync tasks to enqueue...');
  await new Promise((resolve) => setTimeout(resolve, 800));

  // Phase 3: Verification queries using tenant queries to satisfy RLS
  console.log('Verifying data entry...');
  const mappingCheck = await db.tenantQuery(
    hotelId,
    'SELECT id, sync_status, ota_guest_name FROM channel_bookings WHERE ota_booking_id = $1 LIMIT 1',
    [payload.reservation.id]
  );
  if (mappingCheck.rows.length === 0) {
    console.error('Test Failed: No mapping row created in channel_bookings');
    process.exit(1);
  }
  const mapping = mappingCheck.rows[0];
  console.log(`Success: Mapped booking sync status is '${mapping.sync_status}', guest name is '${mapping.ota_guest_name}'`);

  const jobCheck = await db.tenantQuery(
    hotelId,
    'SELECT id, sync_type, status FROM channel_sync_jobs WHERE hotel_id = $1 AND provider = \'booking_com\' ORDER BY created_at DESC LIMIT 1',
    [hotelId]
  );
  if (jobCheck.rows.length === 0) {
    console.error('Test Failed: No sync job enqueued');
    process.exit(1);
  }
  console.log(`Success: Found sync job of type '${jobCheck.rows[0].sync_type}' in state '${jobCheck.rows[0].status}'`);

  // Phase 4: Test Idempotency
  console.log('Testing idempotency of identical webhook call...');
  const retryResult = await processInboundWebhook('booking_com', headers, bodyString);
  console.log('Retry Result:', retryResult);
  
  if (retryResult.reason?.includes('Duplicate') || retryResult.reason?.includes('exists')) {
    console.log('Success: Idempotency check passed.');
  } else {
    console.error(`Test Failed: Idempotency check failed. Reason: ${retryResult.reason}`);
    process.exit(1);
  }

  console.log('=== ALL INTEGRATION TESTS PASSED SUCCESSFULLY ===');
}

runTest().catch((err) => {
  console.error('Test script crashed:', err);
  process.exit(1);
});
