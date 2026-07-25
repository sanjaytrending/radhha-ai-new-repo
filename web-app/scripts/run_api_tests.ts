import http from 'http';
import { encode } from 'next-auth/jwt';
import fs from 'fs';
import path from 'path';

function loadEnv() {
  const localEnvPath = path.join(process.cwd(), '.env.local');
  const envPath = path.join(process.cwd(), '.env');
  
  const envs: Record<string, string> = {};
  
  const parseFile = (filePath: string) => {
    if (fs.existsSync(filePath)) {
      const content = fs.readFileSync(filePath, 'utf8');
      content.split('\n').forEach((line) => {
        const match = line.match(/^\s*([\w.-]+)\s*=\s*(.*)?\s*$/);
        if (match) {
          const key = match[1];
          let value = match[2] || '';
          if (value.startsWith('"') && value.endsWith('"')) value = value.substring(1, value.length - 1);
          else if (value.startsWith("'") && value.endsWith("'")) value = value.substring(1, value.length - 1);
          
          if (envs[key] === undefined) {
            envs[key] = value.trim();
          }
        }
      });
    }
  };

  parseFile(localEnvPath);
  parseFile(envPath);

  Object.assign(process.env, envs);
}

loadEnv();

const secret = process.env.NEXTAUTH_SECRET;
const TEST_HOTEL_ID = '11111111-1111-1111-1111-111111111111';
const TEST_USER_ID = '44444444-4444-4444-4444-444444444444';
const MOCK_SESSION_TOKEN_HASH = 'some-mock-session-token-hash-123';

async function run() {
  if (!secret) {
    console.error('[Error] NEXTAUTH_SECRET not defined.');
    process.exit(1);
  }

  // Import CSRF library dynamically
  const { generateCsrfToken } = await import('../src/lib/security/csrf');
  const csrfToken = await generateCsrfToken(MOCK_SESSION_TOKEN_HASH);

  // Encode session token
  const sessionToken = await encode({
    token: {
      id: TEST_USER_ID,
      email: 'hoteladmin@radha.ai',
      role: 'Hotel Admin',
      hotel_id: TEST_HOTEL_ID,
      sessionToken: MOCK_SESSION_TOKEN_HASH,
    },
    secret: secret,
  });

  const cookieHeader = `hotel.session-token=${sessionToken}`;
  console.log('Session cookie and CSRF token constructed.');

  // Step 1: GET Rooms
  const rooms: any[] = await new Promise((resolve, reject) => {
    console.log(`\n--- Calling GET Rooms ---`);
    const req = http.request({
      hostname: 'localhost',
      port: 3000,
      path: `/api/rooms?hotel_id=${TEST_HOTEL_ID}`,
      method: 'GET',
      headers: { Cookie: cookieHeader },
    }, (res) => {
      let data = '';
      res.on('data', (c) => data += c);
      res.on('end', () => {
        console.log(`Status: ${res.statusCode}`);
        try {
          const parsed = JSON.parse(data);
          console.log('Rooms:', parsed.rooms?.map((r: any) => `${r.room_number} (ID: ${r.id})`));
          resolve(parsed.rooms || []);
        } catch {
          console.log('Body:', data);
          resolve([]);
        }
      });
    });
    req.on('error', reject);
    req.end();
  });

  if (rooms.length === 0) {
    console.error('No rooms found. Cannot proceed with booking test.');
    return;
  }

  const firstRoomId = rooms[0].id;
  const firstRoomNumber = rooms[0].room_number;
  console.log(`Using room ${firstRoomNumber} (${firstRoomId}) for availability and booking creation tests.`);

  // Step 2: GET Availability
  await new Promise<void>((resolve, reject) => {
    console.log(`\n--- Calling GET Availability ---`);
    const req = http.request({
      hostname: 'localhost',
      port: 3000,
      path: `/api/bookings/availability?hotel_id=${TEST_HOTEL_ID}&check_in=2026-09-01&check_out=2026-09-05`,
      method: 'GET',
      headers: { Cookie: cookieHeader },
    }, (res) => {
      let data = '';
      res.on('data', (c) => data += c);
      res.on('end', () => {
        console.log(`Status: ${res.statusCode}`);
        try {
          console.log('Body:', JSON.stringify(JSON.parse(data), null, 2));
        } catch {
          console.log('Body:', data);
        }
        resolve();
      });
    });
    req.on('error', (e) => { resolve(); });
    req.end();
  });

  // Step 3: POST Booking
  await new Promise<void>((resolve, reject) => {
    console.log(`\n--- Calling POST Booking with valid Room ID ---`);
    const req = http.request({
      hostname: 'localhost',
      port: 3000,
      path: '/api/bookings',
      method: 'POST',
      headers: {
        Cookie: cookieHeader,
        'x-csrf-token': csrfToken,
        'Content-Type': 'application/json',
      },
    }, (res) => {
      let data = '';
      res.on('data', (c) => data += c);
      res.on('end', () => {
        console.log(`Status: ${res.statusCode}`);
        try {
          console.log('Body:', JSON.stringify(JSON.parse(data), null, 2));
        } catch {
          console.log('Body:', data);
        }
        resolve();
      });
    });
    req.on('error', (e) => { resolve(); });
    req.write(JSON.stringify({
      room_id: firstRoomId,
      check_in: '2026-09-01',
      check_out: '2026-09-05',
      guest_name: 'API Test Guest',
      guest_email: 'testguest@example.com',
      source: 'website',
    }));
    req.end();
  });
}

run().catch(e => console.error(e));
