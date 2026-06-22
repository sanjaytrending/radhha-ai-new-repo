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

const TEST_HOTEL_ID = '9f8e7d6c-5b4a-4f2e-8d0c-9b8a7f6e5d4c';
const TEST_USER_ID = '4f3e2d1c-0b9a-4f7e-8d5c-4b3a2f1e0d9c';
const TEST_GUEST_ID = '6f5e4d3c-2b1a-4f9e-8d7c-6b5a4f3e2d1c';
const TEST_ROOM_TYPE_ID = '8f7e6d5c-4b3a-4f1e-8d9c-8b7a6f5e4d3c';
const TEST_ROOM_ID = '7f6e5d4c-3b2a-4f0e-8d8c-7b6a5f4e3d2c';
const TEST_CONVERSATION_ID = '5f4e3d2c-1b0a-4f8e-8d6c-5b4a3f2e1d0c'; // Valid v4 UUID

const pool = new Pool({ connectionString: process.env.DATABASE_URL });

async function setupTestData() {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query("SET LOCAL app.current_hotel_id = ''");
    await client.query(`INSERT INTO hotels (id, name) VALUES ($1, 'Load Test Hotel') ON CONFLICT (id) DO NOTHING`, [TEST_HOTEL_ID]);
    await client.query(`
      INSERT INTO users (id, email, password_hash, role, hotel_id) 
      VALUES ($1, 'staff@hotel.com', '$2a$10$vI8A7y3s4p5o6n7m8l9k0eJ5G6H7I8J9K0L1M2N3O4P5Q6R7S8T9U', 'Manager', $2) 
      ON CONFLICT (id) DO NOTHING
    `, [TEST_USER_ID, TEST_HOTEL_ID]);

    const sessionTokenHash = crypto.createHash('sha256').update('some-session-token').digest('hex');
    await client.query(`
      INSERT INTO user_sessions (user_id, hotel_id, session_token_hash, expires_at) 
      VALUES ($1, $2, $3, $4) 
      ON CONFLICT (session_token_hash) DO NOTHING
    `, [TEST_USER_ID, TEST_HOTEL_ID, sessionTokenHash, new Date(Date.now() + 24 * 60 * 60 * 1000)]);

    await client.query(`INSERT INTO room_types (id, hotel_id, name, capacity, base_price) VALUES ($1, $2, 'Standard', 2, 100.00) ON CONFLICT (id) DO NOTHING`, [TEST_ROOM_TYPE_ID, TEST_HOTEL_ID]);
    await client.query(`INSERT INTO rooms (id, hotel_id, room_type_id, room_number, status) VALUES ($1, $2, $3, 'L-0', 'available') ON CONFLICT (id) DO NOTHING`, [TEST_ROOM_ID, TEST_HOTEL_ID, TEST_ROOM_TYPE_ID]);
    await client.query(`INSERT INTO guests (id, hotel_id, name, email, phone) VALUES ($1, $2, 'Load Guest', 'guest@example.com', '+1234567890') ON CONFLICT (id) DO NOTHING`, [TEST_GUEST_ID, TEST_HOTEL_ID]);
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

async function run() {
  await setupTestData();

  const secret = process.env.NEXTAUTH_SECRET;
  const sessionToken = await encode({
    token: {
      id: TEST_USER_ID,
      email: 'staff@hotel.com',
      role: 'Manager',
      hotel_id: TEST_HOTEL_ID,
      sessionToken: 'some-session-token'
    },
    secret: secret!,
  });

  const cookieHeader = `next-auth.session-token=${sessionToken}`;
  const { generateCsrfToken } = await import('../src/lib/security/csrf');
  const csrfToken = await generateCsrfToken('some-session-token');

  const payload = JSON.stringify({
    conversation_id: TEST_CONVERSATION_ID,
    message: 'Hello World from direct scripts folder debug',
    sender_name: 'Staff Member',
    staff_id: TEST_USER_ID,
  });

  const postOptions = {
    hostname: 'localhost',
    port: 3000,
    path: '/api/chat/messages',
    method: 'POST',
    headers: {
      Cookie: cookieHeader,
      'x-csrf-token': csrfToken,
      'Content-Type': 'application/json',
      'Content-Length': Buffer.byteLength(payload),
    },
  };

  const req = http.request(postOptions, (res) => {
    let data = '';
    res.on('data', (c) => data += c);
    res.on('end', () => {
      console.log('Status Code:', res.statusCode);
      console.log('Response Body:', data);
      cleanupTestData().then(() => {
        pool.end().then(() => {
          process.exit(0);
        });
      });
    });
  });

  req.on('error', (e) => {
    console.error('Request Error:', e);
    cleanupTestData().then(() => {
      pool.end().then(() => {
        process.exit(1);
      });
    });
  });

  req.write(payload);
  req.end();
}

run();
