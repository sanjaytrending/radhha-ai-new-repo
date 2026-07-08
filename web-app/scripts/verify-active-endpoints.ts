import http from 'http';
import { encode } from 'next-auth/jwt';
import fs from 'fs';
import path from 'path';
import { Pool } from 'pg';
import crypto from 'crypto';

// Load env
const envPath = path.join(process.cwd(), '.env');
if (fs.existsSync(envPath)) {
  const content = fs.readFileSync(envPath, 'utf8');
  content.split('\n').forEach((line) => {
    const match = line.match(/^\s*([\w.-]+)\s*=\s*(.*)?\s*$/);
    if (match) {
      const key = match[1];
      let value = match[2] || '';
      if (value.startsWith('"') && value.endsWith('"')) value = value.substring(1, value.length - 1);
      process.env[key] = value;
    }
  });
}

let connectionString = process.env.DATABASE_URL;
if (connectionString && (connectionString.includes('localhost') || connectionString.includes('127.0.0.1'))) {
  console.log('Connecting as postgres superuser for setup/cleanup...');
  connectionString = 'postgresql://postgres:password@localhost:5432/radha_ai';
}
const pool = new Pool({ connectionString });

const TEST_HOTEL_ID = '9f8e7d6c-5b4a-3f2e-1d0c-9b8a7f6e5d4c';
const TEST_USER_ID = '4f3e2d1c-0b9a-8f7e-6d5c-4b3a2f1e0d9c';
const TEST_GUEST_ID = '6f5e4d3c-2b1a-0f9e-8d7c-6b5a4f3e2d1c';
const TEST_ROOM_TYPE_ID = '8f7e6d5c-4b3a-2f1e-0d9c-8b7a6f5e4d3c';
const TEST_ROOM_ID = '7f6e5d4c-3b2a-1f0e-9d8c-7b6a5f4e0000';
const TEST_CONVERSATION_ID = '5f4e3d2c-1b0a-9f8e-7d6c-5b4a3f2e1d0c';

async function setupTestData() {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query("SET LOCAL app.current_hotel_id = ''");

    await client.query(`INSERT INTO hotels (id, name) VALUES ($1, 'Verification Hotel') ON CONFLICT (id) DO NOTHING`, [TEST_HOTEL_ID]);
    await client.query(`
      INSERT INTO users (id, email, password_hash, role, hotel_id) 
      VALUES ($1, 'verification@hotel.com', '$2a$10$vI8A7y3s4p5o6n7m8l9k0eJ5G6H7I8J9K0L1M2N3O4P5Q6R7S8T9U', 'Super Admin', $2) 
      ON CONFLICT (id) DO NOTHING
    `, [TEST_USER_ID, TEST_HOTEL_ID]);

    const sessionTokenHash = crypto.createHash('sha256').update('some-session-token').digest('hex');
    await client.query(`
      INSERT INTO user_sessions (user_id, hotel_id, session_token_hash, expires_at) 
      VALUES ($1, $2, $3, $4) 
      ON CONFLICT (session_token_hash) DO NOTHING
    `, [TEST_USER_ID, TEST_HOTEL_ID, sessionTokenHash, new Date(Date.now() + 24 * 60 * 60 * 1000)]);

    await client.query(`INSERT INTO room_types (id, hotel_id, name, capacity, base_price) VALUES ($1, $2, 'Standard', 2, 100.00) ON CONFLICT (id) DO NOTHING`, [TEST_ROOM_TYPE_ID, TEST_HOTEL_ID]);
    await client.query(`INSERT INTO rooms (id, hotel_id, room_type_id, room_number, status) VALUES ($1, $2, $3, 'V-101', 'available') ON CONFLICT (id) DO NOTHING`, [TEST_ROOM_ID, TEST_HOTEL_ID, TEST_ROOM_TYPE_ID]);
    await client.query(`INSERT INTO guests (id, hotel_id, name, email, phone) VALUES ($1, $2, 'Verification Guest', 'verification@example.com', '+1234567890') ON CONFLICT (id) DO NOTHING`, [TEST_GUEST_ID, TEST_HOTEL_ID]);
    await client.query(`INSERT INTO conversations (id, hotel_id, guest_id, platform, status, responder_mode, last_guest_message_at) VALUES ($1, $2, $3, 'whatsapp', 'active', 'human', CURRENT_TIMESTAMP) ON CONFLICT (id) DO NOTHING`, [TEST_CONVERSATION_ID, TEST_HOTEL_ID, TEST_GUEST_ID]);

    await client.query('COMMIT');
    console.log('[Setup] Seeded test database.');
  } catch (err: any) {
    await client.query('ROLLBACK');
    console.error('Setup error:', err.message);
  } finally {
    client.release();
  }
}

async function cleanupTestData() {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query("SET LOCAL app.current_hotel_id = ''");
    await client.query('DELETE FROM user_sessions WHERE hotel_id = $1', [TEST_HOTEL_ID]);
    await client.query('DELETE FROM users WHERE hotel_id = $1', [TEST_HOTEL_ID]);
    await client.query('DELETE FROM conversations WHERE hotel_id = $1', [TEST_HOTEL_ID]);
    await client.query('DELETE FROM guests WHERE hotel_id = $1', [TEST_HOTEL_ID]);
    await client.query('DELETE FROM rooms WHERE hotel_id = $1', [TEST_HOTEL_ID]);
    await client.query('DELETE FROM room_types WHERE hotel_id = $1', [TEST_HOTEL_ID]);
    await client.query('DELETE FROM hotels WHERE id = $1', [TEST_HOTEL_ID]);
    await client.query('COMMIT');
    console.log('[Cleanup] Database clean.');
  } catch (err: any) {
    await client.query('ROLLBACK');
    console.error('Cleanup error:', err.message);
  } finally {
    client.release();
  }
}

async function verify() {
  await setupTestData();

  const secret = process.env.NEXTAUTH_SECRET;
  const sessionToken = await encode({
    token: {
      id: TEST_USER_ID,
      email: 'verification@hotel.com',
      role: 'Super Admin',
      hotel_id: TEST_HOTEL_ID,
      sessionToken: 'some-session-token'
    },
    secret: secret!,
  });

  const cookieHeader = `next-auth.session-token=${sessionToken}`;

  const endpoints = [
    { name: 'HEALTH', path: '/api/health', method: 'GET', authenticated: false },
    { name: 'STATS', path: '/api/dashboard/stats', method: 'GET', authenticated: true },
    { name: 'ROOMS', path: '/api/rooms', method: 'GET', authenticated: true },
    { name: 'BOOKINGS', path: '/api/bookings', method: 'GET', authenticated: true },
    { name: 'SECURITY SCAN HISTORY', path: '/api/security/analyze', method: 'GET', authenticated: true },
  ];

  console.log('\n--- VERIFYING ENDPOINTS ON http://localhost:3000 ---');

  for (const ep of endpoints) {
    await new Promise<void>((resolve) => {
      const options = {
        hostname: 'localhost',
        port: 3000,
        path: ep.path,
        method: ep.method,
        headers: ep.authenticated ? { Cookie: cookieHeader } : {},
      };

      const req = http.request(options, (res) => {
        let data = '';
        res.on('data', (c) => data += c);
        res.on('end', () => {
          console.log(`Endpoint: ${ep.name} (${ep.path})`);
          console.log(`Status:   ${res.statusCode}`);
          console.log(`Result:   ${res.statusCode === 200 ? '✓ Working' : '✗ Failed'}`);
          if (res.statusCode !== 200) {
            console.log(`Error Body: ${data.substring(0, 150)}`);
          }
          console.log();
          resolve();
        });
      });

      req.on('error', (e) => {
        console.log(`Endpoint: ${ep.name} - ERROR: ${e.message}\n`);
        resolve();
      });
      req.end();
    });
  }

  await cleanupTestData();
  await pool.end();
  process.exit(0);
}

verify();
