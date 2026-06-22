import { Pool } from 'pg';
import fs from 'fs';
import path from 'path';
import http from 'http';
import { encode } from 'next-auth/jwt';
import crypto from 'crypto';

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
const pool = new Pool({ connectionString });

const TEST_HOTEL_ID = '9f8e7d6c-5b4a-4f2e-8d0c-9b8a7f6e5d4c';
const TEST_USER_ID = '4f3e2d1c-0b9a-4f7e-8d5c-4b3a2f1e0d9c';
const TEST_ROOM_TYPE_ID = '8f7e6d5c-4b3a-4f1e-8d9c-8b7a6f5e4d3c';

function makeRequest(
  options: http.RequestOptions,
  bodyData: string
): Promise<{ statusCode?: number; body?: string; errorMsg?: string; latency: number }> {
  return new Promise((resolve) => {
    const start = Date.now();
    const req = http.request(options, (res) => {
      let data = '';
      res.on('data', (c) => data += c);
      res.on('end', () => {
        resolve({
          statusCode: res.statusCode,
          body: data,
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

async function run() {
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

  const concurrency = 500;
  console.log(`Running diagnostics at ${concurrency} concurrency...`);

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

  const results = await Promise.all(reqs.map(f => f()));
  
  const errors = results.filter(r => r.statusCode !== 200 && r.statusCode !== 201);
  console.log(`Total requests: ${concurrency}. Total errors: ${errors.length}`);
  
  if (errors.length > 0) {
    console.log('Sample errors (first 10):');
    errors.slice(0, 10).forEach((err, idx) => {
      console.log(`Error ${idx + 1}: Status = ${err.statusCode}, Msg = ${err.errorMsg}, Body = ${err.body}`);
    });
  } else {
    console.log('No errors found at 500 concurrency!');
  }

  await pool.end();
}

run();
