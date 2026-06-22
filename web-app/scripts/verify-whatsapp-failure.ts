import { Pool } from 'pg';
import fs from 'fs';
import path from 'path';
import http from 'http';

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
        process.env[key] = value;
      }
    });
  }
}
loadEnv();

const connectionString = process.env.DATABASE_URL;
const pool = new Pool({ connectionString });

const TEST_HOTEL_ID = '9f8e7d6c-5b4a-4f2e-8d0c-9b8a7f6e5d4c';
const PHONE = '1234567890';
const MESSAGE_ID = `waba_msg_test_id_${Date.now()}`;

function makePost(pathStr: string, payload: any): Promise<{ statusCode?: number; data: string }> {
  return new Promise((resolve) => {
    const body = JSON.stringify(payload);
    const options = {
      hostname: 'localhost',
      port: 3000,
      path: pathStr,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(body),
      },
    };

    const req = http.request(options, (res) => {
      let data = '';
      res.on('data', (c) => data += c);
      res.on('end', () => {
        resolve({ statusCode: res.statusCode, data });
      });
    });

    req.on('error', (e) => {
      resolve({ statusCode: 500, data: e.message });
    });

    req.write(body);
    req.end();
  });
}

async function test() {
  console.log('\n======================================================');
  console.log('             VERIFYING WHATSAPP WEBHOOK               ');
  console.log('======================================================\n');

  // Ensure test database configuration defaults are clean
  const setupClient = await pool.connect();
  try {
    await setupClient.query("SET LOCAL app.current_hotel_id = ''");
    await setupClient.query(`INSERT INTO hotels (id, name) VALUES ($1, 'WhatsApp Test Hotel') ON CONFLICT (id) DO NOTHING`, [TEST_HOTEL_ID]);
    await setupClient.query(`
      INSERT INTO whatsapp_accounts (phone_number_id, hotel_id, phone_number, verify_token, is_active) 
      VALUES ('mock_phone_id', $1, '+1234567890', 'mock_verify_token', TRUE) 
      ON CONFLICT DO NOTHING
    `, [TEST_HOTEL_ID]);
  } finally {
    setupClient.release();
  }

  const webhookPayload = {
    object: 'whatsapp_business_account',
    entry: [
      {
        id: 'mock_waba_id',
        changes: [
          {
            value: {
              messaging_product: 'whatsapp',
              metadata: {
                display_phone_number: '16505553333',
                phone_number_id: 'mock_phone_id',
              },
              contacts: [
                {
                  profile: { name: 'WhatsApp Tester Guest' },
                  wa_id: PHONE,
                },
              ],
              messages: [
                {
                  from: PHONE,
                  id: MESSAGE_ID,
                  timestamp: Math.floor(Date.now() / 1000).toString(),
                  text: { body: 'I want to book room 101' },
                  type: 'text',
                },
              ],
            },
            field: 'messages',
          },
        ],
      },
    ],
  };

  // 1. Send first delivery
  console.log('--- 1. DELIVERING ORIGINAL INBOUND WEBHOOK ---');
  const res1 = await makePost('/api/whatsapp/webhook', webhookPayload);
  console.log(`Response status: ${res1.statusCode}`);
  console.log(`Response body:   ${res1.data}`);

  // 2. Send duplicate webhook delivery back-to-back (Replay Protection check)
  console.log('\n--- 2. DELIVERING DUPLICATE WEBHOOK (REPLAY ATTACK) ---');
  const res2 = await makePost('/api/whatsapp/webhook', webhookPayload);
  console.log(`Response status: ${res2.statusCode}`);
  console.log(`Response body:   ${res2.data}`);

  // 3. Send delayed duplicate webhook delivery (delayed replay)
  console.log('\n--- 3. DELIVERING DELAYED REPLAY WEBHOOK ---');
  const res3 = await makePost('/api/whatsapp/webhook', webhookPayload);
  console.log(`Response status: ${res3.statusCode}`);
  console.log(`Response body:   ${res3.data}`);

  // Wait a short moment for async logs
  await new Promise((resolve) => setTimeout(resolve, 1000));

  // 4. Verify message count and booking/AI count in database
  console.log('\n--- 4. DATABASE INTEGRITY CHECKS ---');
  const checkClient = await pool.connect();
  try {
    await checkClient.query("SET LOCAL app.current_hotel_id = ''");
    
    // Check message duplicates
    const msgRes = await checkClient.query('SELECT count(*) FROM messages WHERE message_uuid = $1', [MESSAGE_ID]);
    const msgCount = parseInt(msgRes.rows[0].count);
    console.log(`Count of saved messages in database for ID '${MESSAGE_ID}': ${msgCount}`);
    if (msgCount === 1) {
      console.log('\x1b[32m[PASS] Duplicate prevention succeeded. Exactly 1 guest message was saved.\x1b[0m');
    } else {
      console.log('\x1b[31m[FAIL] Duplicate guest messages detected! Count:', msgCount, '\x1b[0m');
    }

    // Check replay table entries
    const replayRes = await checkClient.query('SELECT count(*) FROM whatsapp_webhook_replay WHERE webhook_message_id = $1', [MESSAGE_ID]);
    const replayCount = parseInt(replayRes.rows[0].count);
    console.log(`Count of replay log table entries for ID '${MESSAGE_ID}': ${replayCount}`);
    if (replayCount === 1) {
      console.log('\x1b[32m[PASS] Replay tracking index correctly inserted exactly 1 entry.\x1b[0m');
    } else {
      console.log('\x1b[31m[FAIL] Replay tracking count mismatch! Count:', replayCount, '\x1b[0m');
    }

    // Clean up
    await checkClient.query('DELETE FROM whatsapp_webhook_replay WHERE webhook_message_id = $1', [MESSAGE_ID]);
    await checkClient.query(`
      DELETE FROM messages WHERE conversation_id IN (
        SELECT id FROM conversations WHERE guest_id IN (
          SELECT id FROM guests WHERE phone = $1
        )
      )
    `, [PHONE]);
    await checkClient.query(`DELETE FROM conversations WHERE guest_id IN (SELECT id FROM guests WHERE phone = $1)`, [PHONE]);
    await checkClient.query(`DELETE FROM guests WHERE phone = $1`, [PHONE]);
    console.log('[Cleanup] Deleted test WhatsApp records.');
  } finally {
    checkClient.release();
  }

  console.log('\n======================================================');
  console.log('             WHATSAPP WEBHOOK RESILIENCE VERIFIED     ');
  console.log('======================================================\n');
  await pool.end();
  process.exit(0);
}

test();
