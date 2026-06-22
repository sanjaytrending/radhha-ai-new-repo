import http from 'http';
import { encode } from 'next-auth/jwt';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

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

const TEST_HOTEL_ID = '9f8e7d6c-5b4a-4f2e-8d0c-9b8a7f6e5d4c';
const TEST_USER_ID = '4f3e2d1c-0b9a-4f7e-8d5c-4b3a2f1e0d9c';

async function testSingleBooking() {
  const secret = process.env.NEXTAUTH_SECRET || 'e9d24cbfa60893a7d4a2d816a7f5a9e3d489b14c3e8fd9b6c5e219ba37d04f2c';
  const sessionToken = await encode({
    token: {
      id: TEST_USER_ID,
      email: 'staff@hotel.com',
      role: 'Manager',
      hotel_id: TEST_HOTEL_ID,
      sessionToken: 'some-session-token'
    },
    secret,
  });

  const { generateCsrfToken } = await import('../src/lib/security/csrf');
  const csrfToken = await generateCsrfToken('some-session-token');

  const payload = JSON.stringify({
    room_id: '7f6e5d4c-3b2a-4f0e-8d8c-7b6a5f4e0000',
    check_in: '2026-07-01',
    check_out: '2026-07-05',
    guest_name: `Single Stress Guest`,
    guest_email: `singlestress@example.com`,
    source: 'website',
  });

  const postOptions = {
    hostname: 'localhost',
    port: 3000,
    path: '/api/bookings',
    method: 'POST',
    headers: {
      Cookie: `next-auth.session-token=${sessionToken}`,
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
      console.log('Response Headers:', res.headers);
      console.log('Response Body:', data);
      process.exit(0);
    });
  });

  req.on('error', (err) => {
    console.error('Request Error:', err);
    process.exit(1);
  });

  req.write(payload);
  req.end();
}

testSingleBooking();
