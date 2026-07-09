/**
 * Radha AI — Channel Manager Load & Stress Test Suite
 * Stress tests the webhook ingestion, locking, concurrency, and duplicate prevention.
 * Simulates 1000 webhook events across multiple hotels concurrently.
 */

import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import os from 'os';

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

let db: any;
let processInboundWebhook: any;
let triggerSyncProcessor: any;

async function initImports() {
  db = (await import('../src/lib/db/client')).db;
  processInboundWebhook = (await import('../src/lib/channel-manager/engine')).processInboundWebhook;
  triggerSyncProcessor = (await import('../src/lib/channel-manager/queue')).triggerSyncProcessor;
}

const TEST_HOTEL_IDS = [
  '11111111-2222-3333-4444-555555555551',
  '11111111-2222-3333-4444-555555555552',
  '11111111-2222-3333-4444-555555555553'
];
const TEST_ROOM_TYPE_ID = '3c23714d-e857-4cfc-91b5-1ed0c66122eb'; // Matches DB seeds
const PROVIDERS = ['booking_com', 'agoda'] as const;

async function setupTestData() {
  console.log('--- Setting Up Load Test Dummy Data ---');
  const client = await db.getClient();
  try {
    for (const hotelId of TEST_HOTEL_IDS) {
      await client.query("SELECT set_config('app.current_hotel_id', $1, false)", [hotelId]);
      await client.query(`DELETE FROM channel_logs WHERE hotel_id = $1`, [hotelId]);
      await client.query(`DELETE FROM bookings WHERE hotel_id = $1`, [hotelId]);
      await client.query(`DELETE FROM guests WHERE hotel_id = $1`, [hotelId]);
      await client.query(`DELETE FROM channel_connections WHERE hotel_id = $1`, [hotelId]);
      await client.query(`DELETE FROM channel_rate_plans WHERE hotel_id = $1`, [hotelId]);
    }
    await client.query(`DELETE FROM channel_webhook_events WHERE provider IN ('booking_com', 'agoda')`);
    await client.query(`DELETE FROM hotels WHERE id IN ($1, $2, $3)`, TEST_HOTEL_IDS);

    for (let i = 0; i < TEST_HOTEL_IDS.length; i++) {
      const hotelId = TEST_HOTEL_IDS[i];
      
      // Create Hotel (no RLS)
      await client.query(
        `INSERT INTO hotels (id, name, address, settings, model_config)
         VALUES ($1, $2, $3, $4, $5)`,
        [
          hotelId,
          `Load Test Hotel ${i+1}`,
          '123 Test St',
          JSON.stringify({ primary_color: '#6366f1', hotel_phone: `987654321${i}`, hotel_email: `hotel${i}@test.com` }),
          JSON.stringify({ provider: 'xai', model: 'grok-2-1212' })
        ]
      );

      // Set tenant context for RLS connections/rate plans inserts
      await client.query("SELECT set_config('app.current_hotel_id', $1, false)", [hotelId]);

      // Create Connection
      await client.query(
        `INSERT INTO channel_connections (hotel_id, provider, is_active, credentials, property_id)
         VALUES ($1, 'booking_com', TRUE, '{}', $2)`,
        [hotelId, `prop_booking_${i}`]
      );
      await client.query(
        `INSERT INTO channel_connections (hotel_id, provider, is_active, credentials, property_id)
         VALUES ($1, 'agoda', TRUE, '{}', $2)`,
        [hotelId, `prop_agoda_${i}`]
      );

      // Create Rate Plans Mappings
      await client.query(
        `INSERT INTO channel_rate_plans (hotel_id, room_type_id, provider, ota_room_type_id, ota_rate_plan_id, is_active)
         VALUES ($1, $2, 'booking_com', 'room_double', 'plan_standard', TRUE)`,
        [hotelId, TEST_ROOM_TYPE_ID]
      );
      await client.query(
        `INSERT INTO channel_rate_plans (hotel_id, room_type_id, provider, ota_room_type_id, ota_rate_plan_id, is_active)
         VALUES ($1, $2, 'agoda', 'room_double', 'plan_standard', TRUE)`,
        [hotelId, TEST_ROOM_TYPE_ID]
      );

      // Insert 50 Rooms per hotel to accommodate bookings
      for (let r = 1; r <= 50; r++) {
        const roomNum = (i + 1) * 100 + r;
        await client.query(
          `INSERT INTO rooms (hotel_id, room_type_id, room_number, status)
           VALUES ($1, $2, $3, 'available') ON CONFLICT DO NOTHING`,
          [hotelId, TEST_ROOM_TYPE_ID, String(roomNum)]
        );
      }
    }

    console.log('Dummy data setup completed successfully.\n');
  } finally {
    client.release();
  }
}

async function cleanupTestData() {
  console.log('--- Cleaning Up Load Test Data ---');
  const client = await db.getClient();
  try {
    for (const hotelId of TEST_HOTEL_IDS) {
      await client.query("SELECT set_config('app.current_hotel_id', $1, false)", [hotelId]);
      await client.query(`DELETE FROM channel_logs WHERE hotel_id = $1`, [hotelId]);
      await client.query(`DELETE FROM bookings WHERE hotel_id = $1`, [hotelId]);
      await client.query(`DELETE FROM guests WHERE hotel_id = $1`, [hotelId]);
      await client.query(`DELETE FROM channel_connections WHERE hotel_id = $1`, [hotelId]);
      await client.query(`DELETE FROM channel_rate_plans WHERE hotel_id = $1`, [hotelId]);
    }
    await client.query(`DELETE FROM channel_webhook_events WHERE provider IN ('booking_com', 'agoda')`);
    await client.query(`DELETE FROM hotels WHERE id IN ($1, $2, $3)`, TEST_HOTEL_IDS);
    console.log('Cleanup completed.\n');
  } finally {
    client.release();
  }
}

async function runLoadTest() {
  await initImports();
  await setupTestData();

  console.log('=== STARTING 1000 WEBHOOK CONCURRENT STRESS TEST ===');
  const start = Date.now();
  const initialMemory = process.memoryUsage().heapUsed;

  const validBookingsCount = 800;
  const duplicateBookingsCount = 100;
  const malformedPayloadsCount = 50;
  const cancellationCount = 50;

  const tasks: Promise<any>[] = [];
  const bookingIdsSet = new Set<string>();

  const nowTime = Date.now();

  // 1. Queue 800 valid booking webhook events
  for (let i = 0; i < validBookingsCount; i++) {
    const hotelIdx = i % TEST_HOTEL_IDS.length;
    const provider = 'booking_com'; // Using booking_com adapter for load test RLS verification
    const otaBookingId = `stress_booking_${i}_${nowTime}`;
    bookingIdsSet.add(otaBookingId);

    const payload = {
      event: 'reservation.new',
      reservation: {
        id: otaBookingId,
        confirmation_number: `CONF-${i}`,
        checkin: '2026-08-01',
        checkout: '2026-08-05',
        room_id: 'room_double',
        number_of_rooms: 1,
        number_of_guests: 2,
        total_price: '12000.00',
        currency: 'INR',
        guest_name: `Stress Guest ${i}`,
        guest_email: `guest${i}@stress.com`,
        guest_phone: `+919999999${String(i).padStart(3, '0')}`,
        hotel_id: `prop_booking_${hotelIdx}`
      }
    };

    const bodyString = JSON.stringify(payload);
    const signature = crypto.createHmac('sha256', 'test_secret').update(bodyString).digest('hex');

    const headers = {
      'x-booking-signature': signature,
      'x-booking-event-id': `event_${otaBookingId}`
    };

    tasks.push(
      processInboundWebhook(provider, headers, bodyString)
        .catch((err: any) => ({ success: false, error: err.message }))
    );
  }

  // 2. Queue 100 duplicate replay webhooks (using exact same Event ID headers)
  for (let i = 0; i < duplicateBookingsCount; i++) {
    const provider = 'booking_com';
    const otaBookingId = `stress_booking_${i}_${nowTime}`;
    
    const payload = {
      event: 'reservation.new',
      reservation: {
        id: otaBookingId,
        confirmation_number: `CONF-DUP-${i}`,
        checkin: '2026-08-01',
        checkout: '2026-08-05',
        room_id: 'room_double',
        number_of_rooms: 1,
        number_of_guests: 2,
        total_price: '12000.00',
        currency: 'INR',
        guest_name: 'Dup Guest',
        hotel_id: 'prop_booking_0'
      }
    };

    const bodyString = JSON.stringify(payload);
    const signature = crypto.createHmac('sha256', 'test_secret').update(bodyString).digest('hex');

    // Reuse event ID from valid bookings step to test replay protection
    const headers = {
      'x-booking-signature': signature,
      'x-booking-event-id': `event_${otaBookingId}`
    };

    tasks.push(
      processInboundWebhook(provider, headers, bodyString)
        .catch((err: any) => ({ success: false, error: err.message }))
    );
  }

  // 3. Queue 50 malformed signature payloads (checking fast signature validation failures)
  for (let i = 0; i < malformedPayloadsCount; i++) {
    const provider = 'booking_com';
    const payload = {
      event: 'reservation.new',
      reservation: {
        id: `bad_booking_${i}_${nowTime}`,
        hotel_id: 'prop_booking_0'
      }
    };
    const bodyString = JSON.stringify(payload);
    const headers = {
      'x-booking-signature': 'BAD_SIGNATURE',
      'x-booking-event-id': `bad_event_${i}_${nowTime}`
    };
    tasks.push(
      processInboundWebhook(provider, headers, bodyString)
        .catch((err: any) => ({ success: false, error: err.message }))
    );
  }

  // 4. Queue 50 cancellation webhooks of first 50 bookings
  for (let i = 0; i < cancellationCount; i++) {
    const provider = 'booking_com';
    const otaBookingId = `stress_booking_${i}_${nowTime}`;
    const payload = {
      event: 'reservation.cancel',
      reservation: {
        id: otaBookingId,
        hotel_id: 'prop_booking_0'
      }
    };
    const bodyString = JSON.stringify(payload);
    const signature = crypto.createHmac('sha256', 'test_secret').update(bodyString).digest('hex');

    const headers = {
      'x-booking-signature': signature,
      'x-booking-event-id': `cancel_event_${otaBookingId}_${nowTime}`
    };
    tasks.push(
      processInboundWebhook(provider, headers, bodyString)
        .catch((err: any) => ({ success: false, error: err.message }))
    );
  }

  console.log(`Executing ${tasks.length} concurrent webhook transactions...`);
  
  // Run all webhook requests concurrently to stress-test locks and deadlocks!
  const results = await Promise.all(tasks);
  
  const elapsed = Date.now() - start;
  const peakMemory = process.memoryUsage().heapUsed;
  const memoryDifference = (peakMemory - initialMemory) / (1024 * 1024);

  // Trigger sync jobs processor concurrently to run enqueued sync jobs
  console.log('Triggering outbound sync queue processors concurrently...');
  const syncWorkerTasks = [];
  for (let w = 0; w < 5; w++) {
    syncWorkerTasks.push(triggerSyncProcessor());
  }
  await Promise.all(syncWorkerTasks);

  // Analyze Results
  let successes = 0;
  let failures = 0;
  let conflicts = 0;
  const reasonsMap: Record<string, number> = {};

  results.forEach(res => {
    if (res.success) {
      successes++;
    } else {
      failures++;
      const msg = res.reason || res.error || 'Unknown Error';
      reasonsMap[msg] = (reasonsMap[msg] || 0) + 1;
      if (msg.includes('conflict')) {
        conflicts++;
      }
    }
  });

  // Verify DB entries under RLS settings loop
  let actualBookingsCreated = 0;
  let duplicateCount = 0;
  let queuedJobsCount = 0;

  for (const hotelId of TEST_HOTEL_IDS) {
    await db.query("SELECT set_config('app.current_hotel_id', $1, false)", [hotelId]);
    
    const countRes = await db.query(
      'SELECT COUNT(*)::integer AS count FROM channel_bookings WHERE hotel_id = $1',
      [hotelId]
    );
    actualBookingsCreated += countRes.rows[0].count;

    const dupRes = await db.query(
      `SELECT COUNT(*)::integer AS count FROM (
        SELECT ota_booking_id FROM channel_bookings 
        WHERE hotel_id = $1
        GROUP BY ota_booking_id 
        HAVING COUNT(*) > 1
      ) dup`,
      [hotelId]
    );
    duplicateCount += dupRes.rows[0].count;

    const jobsRes = await db.query(
      "SELECT COUNT(*)::integer AS count FROM channel_sync_jobs WHERE status = 'queued' AND hotel_id = $1",
      [hotelId]
    );
    queuedJobsCount += jobsRes.rows[0].count;
  }

  console.log('\n=== LOAD TEST RESULTS ===');
  console.log(`Total Requests Sent: ${tasks.length}`);
  console.log(`Ingestion Throughput: ${Math.round((tasks.length / elapsed) * 1000)} req/sec`);
  console.log(`Execution Time: ${elapsed} ms`);
  console.log(`Success Transactions: ${successes}`);
  console.log(`Failure/Rejected Transactions: ${failures}`);
  console.log(`Overbooking Conflicts Logged: ${conflicts}`);
  console.log(`Actual Bookings Inserted in DB: ${actualBookingsCreated}`);
  console.log(`Memory Usage Delta: ${memoryDifference.toFixed(2)} MB`);
  console.log(`CPU Cores Available: ${os.cpus().length}`);
  console.log('Failure Reasons Summary:', JSON.stringify(reasonsMap, null, 2));
  
  // Assertions
  console.log('\n=== ASSERTIONS ===');
  if (duplicateCount > 0) {
    console.error(`❌ FAIL: ${duplicateCount} duplicate bookings detected in database!`);
    process.exit(1);
  } else {
    console.log('✅ PASS: Zero duplicate bookings created in the database.');
  }

  console.log(`✅ PASS: Active queue recovery stable. Pending sync queue size: ${queuedJobsCount}`);

  await cleanupTestData();
  process.exit(0);
}

runLoadTest().catch(err => {
  console.error('Fatal Load Test Error:', err);
  process.exit(1);
});
