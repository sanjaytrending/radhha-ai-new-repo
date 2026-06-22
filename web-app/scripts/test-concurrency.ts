import { Pool } from 'pg';
import fs from 'fs';
import path from 'path';

// Load environment variables manually
function loadEnv() {
  const envPath = path.join(process.cwd(), '.env');
  if (fs.existsSync(envPath)) {
    const content = fs.readFileSync(envPath, 'utf8');
    content.split('\n').forEach((line) => {
      const match = line.match(/^\s*([\w.-]+)\s*=\s*(.*)?\s*$/);
      if (match) {
        const key = match[1];
        let value = match[2] || '';
        if (value.startsWith('"') && value.endsWith('"')) {
          value = value.substring(1, value.length - 1);
        } else if (value.startsWith("'") && value.endsWith("'")) {
          value = value.substring(1, value.length - 1);
        }
        process.env[key] = value;
      }
    });
  }
}

loadEnv();

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  console.error('[Concurrency Test Error] DATABASE_URL is not set.');
  process.exit(1);
}

const pool = new Pool({ connectionString });

// Test IDs
const HOTEL_ID = '9f8e7d6c-5b4a-3f2e-1d0c-9b8a7f6e5d4c';
const ROOM_TYPE_ID = '8f7e6d5c-4b3a-2f1e-0d9c-8b7a6f5e4d3c';
const ROOM_ID = '7f6e5d4c-3b2a-1f0e-9d8c-7b6a5f4e3d2c';
const GUEST_ID = '6f5e4d3c-2b1a-0f9e-8d7c-6b5a4f3e2d1c';

async function setupTestData() {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    
    // Disable RLS temporarily during test setup
    await client.query("SET LOCAL app.current_hotel_id = ''");

    // 1. Insert test Hotel
    await client.query(`
      INSERT INTO hotels (id, name) 
      VALUES ($1, 'Test Concurrency Hotel') 
      ON CONFLICT (id) DO NOTHING
    `, [HOTEL_ID]);

    // 2. Insert test Room Type
    await client.query(`
      INSERT INTO room_types (id, hotel_id, name, capacity, base_price) 
      VALUES ($1, $2, 'Deluxe Room Type', 2, 120.00) 
      ON CONFLICT (id) DO NOTHING
    `, [ROOM_TYPE_ID, HOTEL_ID]);

    // 3. Insert test Room
    await client.query(`
      INSERT INTO rooms (id, hotel_id, room_type_id, room_number, status) 
      VALUES ($1, $2, $3, '101-Test', 'available') 
      ON CONFLICT (id) DO NOTHING
    `, [ROOM_ID, HOTEL_ID, ROOM_TYPE_ID]);

    // 4. Insert test Guest
    await client.query(`
      INSERT INTO guests (id, hotel_id, name, email) 
      VALUES ($1, $2, 'Test Guest', 'testguest@example.com') 
      ON CONFLICT (id) DO NOTHING
    `, [GUEST_ID, HOTEL_ID]);

    // Clean up any existing bookings for this room to ensure clean state
    await client.query(`
      DELETE FROM bookings WHERE room_id = $1
    `, [ROOM_ID]);

    await client.query('COMMIT');
    console.log('[Setup] Concurrency test data populated successfully.');
  } catch (err: any) {
    await client.query('ROLLBACK');
    console.error('[Setup Error] Failed to seed test database:', err.message);
    throw err;
  } finally {
    client.release();
  }
}

let checkRoomAvailability: any;

async function runBookingTransaction(reqId: number, delayMs: number): Promise<{ success: boolean; reason?: string }> {
  const client = await pool.connect();
  try {
    console.log(`[Req ${reqId}] Starting transaction...`);
    await client.query('BEGIN');
    
    // Set RLS current hotel ID context using set_config to support parameters
    await client.query("SELECT set_config('app.current_hotel_id', $1, true)", [HOTEL_ID]);

    console.log(`[Req ${reqId}] Checking room availability...`);
    const check = await checkRoomAvailability(client, HOTEL_ID, ROOM_ID, '2026-07-01', '2026-07-05');
    
    if (!check.vacant) {
      console.log(`[Req ${reqId}] Check failed: ${check.reason}`);
      await client.query('ROLLBACK');
      return { success: false, reason: check.reason };
    }

    console.log(`[Req ${reqId}] Room vacant. Simulating processing latency of ${delayMs}ms...`);
    await new Promise((resolve) => setTimeout(resolve, delayMs));

    console.log(`[Req ${reqId}] Inserting booking record...`);
    const bookingRef = `TEST-CONF-${reqId}-${Date.now()}`;
    await client.query(`
      INSERT INTO bookings (
        hotel_id, guest_id, room_id, booking_reference, check_in, check_out, 
        status, subtotal, tax_amount, discount_amount, total_amount, payment_status, source
      )
      VALUES ($1, $2, $3, $4, '2026-07-01', '2026-07-05', 'confirmed', 480.00, 86.40, 0, 566.40, 'paid', 'website')
    `, [HOTEL_ID, GUEST_ID, ROOM_ID, bookingRef]);

    await client.query('COMMIT');
    console.log(`[Req ${reqId}] Transaction COMMITTED successfully!`);
    return { success: true };
  } catch (err: any) {
    console.error(`[Req ${reqId}] Error encountered, rolling back:`, err.message);
    await client.query('ROLLBACK');
    return { success: false, reason: err.message };
  } finally {
    client.release();
  }
}

async function verifyBookingStatus() {
  const client = await pool.connect();
  try {
    const res = await client.query('SELECT count(*) FROM bookings WHERE room_id = $1', [ROOM_ID]);
    const bookingCount = parseInt(res.rows[0].count, 10);
    console.log(`\n[Validation] Total booking count for room 101-Test: ${bookingCount}`);
    
    if (bookingCount === 1) {
      console.log('\x1b[32m[PASS] Concurrency check succeeded. Exactly 1 booking was created. Overlapping attempt was rejected.\x1b[0m');
      return true;
    } else {
      console.log('\x1b[31m[FAIL] Concurrency check failed! Double-booking detected. Count:', bookingCount, '\x1b[0m');
      return false;
    }
  } finally {
    client.release();
  }
}

async function cleanupTestData() {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query("SET LOCAL app.current_hotel_id = ''");
    await client.query('DELETE FROM bookings WHERE room_id = $1', [ROOM_ID]);
    await client.query('DELETE FROM rooms WHERE id = $1', [ROOM_ID]);
    await client.query('DELETE FROM room_types WHERE id = $1', [ROOM_TYPE_ID]);
    await client.query('DELETE FROM guests WHERE id = $1', [GUEST_ID]);
    await client.query('DELETE FROM hotels WHERE id = $1', [HOTEL_ID]);
    await client.query('COMMIT');
    console.log('[Cleanup] Test database entries deleted.');
  } catch (err: any) {
    await client.query('ROLLBACK');
    console.error('[Cleanup Error] Failed to delete test data:', err.message);
  } finally {
    client.release();
  }
}

async function runTest() {
  try {
    console.log('--- STARTING CONCURRENCY RACE CONDITION TEST ---');
    // Load module dynamically after env is populated
    const bookingsLib = await import('../src/lib/bookings');
    checkRoomAvailability = bookingsLib.checkRoomAvailability;

    await setupTestData();

    console.log('\nLaunching simultaneous booking requests in parallel...');
    // We run Request 1 with a short artificial latency before writing to check if Request 2 is correctly blocked.
    // Both check availability simultaneously but since checkRoomAvailability starts with FOR UPDATE on the rooms table,
    // the database will serialize them, forcing Request 2 to wait for Request 1 to complete before it checks.
    const results = await Promise.all([
      runBookingTransaction(1, 400),
      runBookingTransaction(2, 0)
    ]);

    console.log('\nResults summary:', results);

    const testPassed = await verifyBookingStatus();

    await cleanupTestData();

    await pool.end();
    
    if (testPassed) {
      process.exit(0);
    } else {
      process.exit(1);
    }
  } catch (err) {
    console.error('[Test Suite Error]:', err);
    await cleanupTestData();
    await pool.end();
    process.exit(1);
  }
}

runTest();
