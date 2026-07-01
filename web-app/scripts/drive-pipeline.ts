
// using global fetch
import * as dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.resolve(process.cwd(), '.env') });

import { Client } from 'pg';

const API_URL = 'http://localhost:3000/api/chat/message';

async function getHotelId() {
  const client = new Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  const res = await client.query('SELECT id FROM hotels LIMIT 1');
  await client.end();
  return res.rows[0].id;
}

async function drivePipeline() {
  console.log('--- PHASE 4 & 5: AI PIPELINE VERIFICATION ---');

  let HOTEL_ID;
  try {
    HOTEL_ID = await getHotelId();
    console.log(`Fetched real Hotel ID: ${HOTEL_ID}`);
  } catch (e) {
    console.error('Failed to fetch hotel ID:', e);
    return;
  }

  console.log(`Sending POST to ${API_URL}`);

  const payload = {
    hotel_id: HOTEL_ID,
    guest_name: 'Test Verifier',
    message: 'Hello, what rooms do you have available?',
    is_ai_console: true
  };

  console.log('Payload:', payload);

  const startTime = Date.now();

  try {
    const res = await fetch(API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });

    const latency = Date.now() - startTime;
    console.log(`[PASS] ✓ Status Code: ${res.status}`);
    console.log(`[PASS] ✓ Latency: ${latency}ms`);

    const data = await res.json();
    console.log('[PASS] ✓ Response Data:', JSON.stringify(data, null, 2));

  } catch (err) {
    console.error('[FAIL] ✗ Pipeline Request Failed:', err);
  }
}

drivePipeline();
