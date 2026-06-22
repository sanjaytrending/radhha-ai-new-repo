import { Pool } from 'pg';
import fs from 'fs';
import path from 'path';
import http from 'http';
import { encode } from 'next-auth/jwt';
import crypto from 'crypto';

// Parse .env manually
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

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  console.error('[Error] DATABASE_URL is not set.');
  process.exit(1);
}

const pool = new Pool({ connectionString });

const TEST_HOTEL_ID = '9f8e7d6c-5b4a-4f2e-8d0c-9b8a7f6e5d4c';
const TEST_USER_ID = '4f3e2d1c-0b9a-4f7e-8d5c-4b3a2f1e0d9c';
const TEST_ROOM_TYPE_ID = '8f7e6d5c-4b3a-4f1e-8d9c-8b7a6f5e4d3c';

async function setupTestData() {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query("SET LOCAL app.current_hotel_id = ''");

    await client.query(`
      INSERT INTO hotels (id, name) VALUES ($1, 'Stress Test Hotel') ON CONFLICT (id) DO NOTHING
    `, [TEST_HOTEL_ID]);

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

    await client.query(`
      INSERT INTO room_types (id, hotel_id, name, capacity, base_price) 
      VALUES ($1, $2, 'Standard Stress Room', 2, 100.00) 
      ON CONFLICT (id) DO NOTHING
    `, [TEST_ROOM_TYPE_ID, TEST_HOTEL_ID]);

    // Insert 1050 rooms so each concurrent request has a unique room to prevent checkRoomAvailability 409 conflicts at 1000 concurrency
    for (let i = 0; i < 1050; i++) {
      const roomId = `7f6e5d4c-3b2a-4f0e-8d8c-7b6a5f4e${i.toString(16).padStart(4, '0')}`;
      await client.query(`
        INSERT INTO rooms (id, hotel_id, room_type_id, room_number, status) 
        VALUES ($1, $2, $3, $4, 'available') 
        ON CONFLICT (id) DO NOTHING
      `, [roomId, TEST_HOTEL_ID, TEST_ROOM_TYPE_ID, `S-${i}`]);
    }

    await client.query('COMMIT');
    console.log('[Setup] Seeded test rooms and session.');
  } catch (err: any) {
    await client.query('ROLLBACK');
    console.error('Setup error:', err.message);
  } finally {
    client.release();
  }
}

async function clearBookings() {
  const client = await pool.connect();
  try {
    await client.query("SET LOCAL app.current_hotel_id = ''");
    await client.query('DELETE FROM bookings WHERE hotel_id = $1', [TEST_HOTEL_ID]);
    await client.query('DELETE FROM guests WHERE hotel_id = $1', [TEST_HOTEL_ID]);
    console.log('[Clear] Cleaned bookings table for hotel.');
  } catch (err: any) {
    console.error('Clear error:', err.message);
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
    await client.query('DELETE FROM bookings WHERE hotel_id = $1', [TEST_HOTEL_ID]);
    await client.query('DELETE FROM guests WHERE hotel_id = $1', [TEST_HOTEL_ID]);
    await client.query('DELETE FROM rooms WHERE hotel_id = $1', [TEST_HOTEL_ID]);
    await client.query('DELETE FROM room_types WHERE hotel_id = $1', [TEST_HOTEL_ID]);
    await client.query('DELETE FROM hotels WHERE id = $1', [TEST_HOTEL_ID]);
    await client.query('COMMIT');
    console.log('[Cleanup] Completed database cleanup.');
  } catch (err: any) {
    await client.query('ROLLBACK');
    console.error('Cleanup error:', err.message);
  } finally {
    client.release();
  }
}

function calculatePercentiles(latencies: number[]) {
  latencies.sort((a, b) => a - b);
  const len = latencies.length;
  if (len === 0) return { p50: 0, p95: 0, p99: 0 };
  return {
    p50: latencies[Math.floor(len * 0.50)],
    p95: latencies[Math.floor(len * 0.95)],
    p99: latencies[Math.floor(len * 0.99)],
  };
}

function makeRequest(
  options: http.RequestOptions,
  bodyData: string
): Promise<{ statusCode?: number; errorMsg?: string; latency: number }> {
  return new Promise((resolve) => {
    const start = Date.now();
    const req = http.request(options, (res) => {
      let data = '';
      res.on('data', (c) => data += c);
      res.on('end', () => {
        resolve({
          statusCode: res.statusCode,
          errorMsg: res.statusCode !== 200 && res.statusCode !== 201 ? data : undefined,
          latency: Date.now() - start,
        });
      });
    });

    req.setTimeout(15000, () => {
      req.destroy();
      resolve({
        statusCode: 504,
        errorMsg: 'Timeout (15s limit)',
        latency: Date.now() - start,
      });
    });

    req.on('error', (err) => {
      resolve({
        statusCode: 500,
        errorMsg: err.message,
        latency: Date.now() - start,
      });
    });

    req.write(bodyData);
    req.end();
  });
}

async function runIteration(concurrency: number, cookieHeader: string, csrfToken: string) {
  console.log(`\n--- RUNNING STRESS TEST AT ${concurrency} CONCURRENT booking writes ---`);
  await clearBookings();

  const reqs = Array.from({ length: concurrency }).map((_, idx) => {
    const roomId = `7f6e5d4c-3b2a-4f0e-8d8c-7b6a5f4e${idx.toString(16).padStart(4, '0')}`;
    const payload = JSON.stringify({
      room_id: roomId,
      check_in: '2026-07-01',
      check_out: '2026-07-05',
      guest_name: `Stress Guest ${idx}`,
      guest_email: `stress${idx}@example.com`,
      source: 'website',
    });

    const postOptions = {
      hostname: 'localhost',
      port: 3000,
      path: '/api/bookings',
      method: 'POST',
      headers: {
        Cookie: cookieHeader,
        'x-csrf-token': csrfToken,
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(payload),
      },
    };

    return () => makeRequest(postOptions, payload);
  });

  const startTime = Date.now();
  // Execute ALL requests in parallel simultaneously
  const results = await Promise.all(reqs.map(f => f()));
  const totalDuration = Date.now() - startTime;

  let successCount = 0;
  let timeoutCount = 0;
  let errorCount = 0;
  const latencies: number[] = [];
  const sampleErrors: any[] = [];

  results.forEach((r) => {
    latencies.push(r.latency);
    if (r.statusCode === 200 || r.statusCode === 201) {
      successCount++;
    } else if (r.statusCode === 504 || (r.errorMsg && r.errorMsg.includes('timeout'))) {
      timeoutCount++;
    } else {
      errorCount++;
      if (sampleErrors.length < 5) {
        sampleErrors.push({ statusCode: r.statusCode, errorMsg: r.errorMsg });
      }
    }
  });

  if (sampleErrors.length > 0) {
    console.log('Sample Error Responses:', JSON.stringify(sampleErrors, null, 2));
  }

  const p = calculatePercentiles(latencies);
  console.log(`Results for ${concurrency} concurrent writes:`);
  console.log(`  - Total Duration:  ${totalDuration} ms`);
  console.log(`  - Success Rate:    ${((successCount / concurrency) * 100).toFixed(2)}% (${successCount}/${concurrency})`);
  console.log(`  - Timeout Rate:    ${((timeoutCount / concurrency) * 100).toFixed(2)}% (${timeoutCount}/${concurrency})`);
  console.log(`  - Other Errors:    ${((errorCount / concurrency) * 100).toFixed(2)}% (${errorCount}/${concurrency})`);
  console.log(`  - P50 Latency:      ${p.p50} ms`);
  console.log(`  - P95 Latency:      ${p.p95} ms`);
  console.log(`  - P99 Latency:      ${p.p99} ms`);

  return {
    concurrency,
    successRate: (successCount / concurrency) * 100,
    timeoutRate: (timeoutCount / concurrency) * 100,
    p50: p.p50,
    p95: p.p95,
    p99: p.p99,
  };
}

async function run() {
  await setupTestData();

  const { generateCsrfToken } = await import('../src/lib/security/csrf');
  const csrfToken = await generateCsrfToken('some-session-token');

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

  const summary = [];
  try {
    for (const concurrency of [50, 100, 250, 500, 1000]) {
      const res = await runIteration(concurrency, cookieHeader, csrfToken);
      summary.push(res);
    }

    console.log('\n======================================================');
    console.log('            STRESS TESTING POOLING SUMMARY            ');
    console.log('======================================================');
    console.table(summary);
    console.log('======================================================');
  } catch (err) {
    console.error('Stress test error:', err);
  } finally {
    await cleanupTestData();
    await pool.end();
  }
}

run();
