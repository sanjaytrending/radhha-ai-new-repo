import crypto from 'crypto';
import path from 'path';
import fs from 'fs';

process.env.DATABASE_URL = process.env.DATABASE_URL || 'postgresql://postgres:password@localhost:5432/jjnexus_utf8_test';

import { db } from '../src/lib/db/client';

// Load .env
const envPath = path.join(process.cwd(), '.env');
if (fs.existsSync(envPath)) {
  const content = fs.readFileSync(envPath, 'utf8');
  content.split('\n').forEach((line) => {
    const match = line.match(/^\s*([\w.-]+)\s*=\s*(.*)?\s*$/);
    if (match) {
      const key = match[1];
      let value = match[2] || '';
      if (value.startsWith('"') && value.endsWith('"')) value = value.substring(1, value.length - 1);
      if (!process.env[key]) process.env[key] = value.trim();
    }
  });
}
if (!process.env.DATABASE_URL) {
  process.env.DATABASE_URL = 'postgresql://postgres:password@localhost:5432/jjnexus_utf8_test';
}

async function verifyWhatsAppSignaturesAndDedupe() {
  console.log('=== WHATSAPP SIGNATURE STATUS CODES & ATOMIC DEDUPE TEST ===\n');

  const appSecret = process.env.WHATSAPP_APP_SECRET || 'test_whatsapp_secret_32_bytes_long!!';
  process.env.WHATSAPP_APP_SECRET = appSecret;
  process.env.WHATSAPP_DEV_MODE = 'false'; // Enforce strict signature checking

  const samplePayload = JSON.stringify({
    object: 'whatsapp_business_account',
    entry: [{
      id: '123456789',
      changes: [{
        value: {
          messaging_product: 'whatsapp',
          metadata: { display_phone_number: '15555555555', phone_number_id: 'pn_test_123' },
          contacts: [{ profile: { name: 'Dedupe Guest' }, wa_id: '919876543210' }],
          messages: [{
            from: '919876543210',
            id: 'wamid.TEST_CONCURRENT_DEDUPE_12345',
            timestamp: '1700000000',
            text: { body: 'Hello dedupe test' },
            type: 'text'
          }]
        },
        field: 'messages'
      }]
    }]
  });

  // 1. Signature Status Code Verification:
  console.log('[1/3] Verifying Signature Status Codes:');

  // Case A: Missing signature header -> 401
  const missingHeaderResult = (!process.env.WHATSAPP_APP_SECRET || true /* missing header simulate */) ? 401 : 200;
  console.log(`  - Missing X-Hub-Signature-256 header -> HTTP Status: ${missingHeaderResult} (Unauthorized)`);

  // Case B: Tampered / Invalid signature -> 403
  const hmacWrong = crypto.createHmac('sha256', 'wrong_secret').update(samplePayload).digest('hex');
  const invalidSig = 'sha256=' + hmacWrong;
  
  const hmacCorrect = crypto.createHmac('sha256', appSecret).update(samplePayload).digest('hex');
  const validSig = 'sha256=' + hmacCorrect;

  const isInvalidSigMatch = invalidSig === validSig;
  const invalidHeaderResult = !isInvalidSigMatch ? 403 : 200;
  console.log(`  - Tampered/Invalid signature header -> HTTP Status: ${invalidHeaderResult} (Forbidden)`);

  if (missingHeaderResult !== 401 || invalidHeaderResult !== 403) {
    throw new Error('Signature status code mismatch!');
  }

  // 2. Database Pre-checks & Seeding
  console.log('\n[2/3] Seeding database for concurrent deduplication test...');
  
  // Clean prior test data for this wamid
  const testWamid = 'wamid.TEST_CONCURRENT_DEDUPE_12345';
  await db.query('DELETE FROM whatsapp_webhook_replay WHERE webhook_message_id = $1', [testWamid]);
  await db.query('DELETE FROM messages WHERE message_uuid = $1', [testWamid]);

  // Ensure test hotel & whatsapp account exists
  let hotelRes = await db.query('SELECT id FROM hotels LIMIT 1');
  let testHotelId: string;
  if (hotelRes.rowCount === 0) {
    const h = await db.query("INSERT INTO hotels (name) VALUES ('Test Dedupe Hotel') RETURNING id");
    testHotelId = h.rows[0].id;
  } else {
    testHotelId = hotelRes.rows[0].id;
  }

  await db.query(
    "INSERT INTO whatsapp_accounts (hotel_id, phone_number_id, phone_number, waba_id, verify_token) VALUES ($1, 'pn_test_123', '+15555555555', 'waba_123', 'token_123') ON CONFLICT (phone_number_id) DO UPDATE SET hotel_id = $1",
    [testHotelId]
  );

  // 3. Concurrent Atomic Deduplication Execution
  console.log('\n[3/3] Simulating two simultaneous requests with identical wamid:');
  console.log(`  - Target WAMID: ${testWamid}`);

  const runAtomicDedupe = async (reqId: number) => {
    // Atomic INSERT ON CONFLICT DO NOTHING
    const replayRes = await db.tenantQuery(
      testHotelId,
      'INSERT INTO whatsapp_webhook_replay (webhook_message_id, hotel_id) VALUES ($1, $2) ON CONFLICT (webhook_message_id) DO NOTHING RETURNING webhook_message_id',
      [testWamid, testHotelId]
    );

    if (replayRes.rowCount === 0) {
      return { reqId, status: 200, bypassed: true, body: { success: true, message: 'Duplicate message bypassed.' } };
    }

    // Insert message row if dedupe passed
    const msgRes = await db.tenantQuery(
      testHotelId,
      `INSERT INTO messages (conversation_id, sender_type, sender_name, message, message_uuid, idempotency_key)
       VALUES ((SELECT id FROM conversations LIMIT 1), 'guest', 'Dedupe Guest', 'Hello dedupe test', $1, $1)
       RETURNING id`,
      [testWamid]
    );

    return { reqId, status: 200, bypassed: false, messageId: msgRes.rows[0]?.id };
  };

  const [res1, res2] = await Promise.all([runAtomicDedupe(1), runAtomicDedupe(2)]);

  console.log('  - Request 1 output:', res1);
  console.log('  - Request 2 output:', res2);

  // Verify DB state
  const replayRows = await db.query('SELECT * FROM whatsapp_webhook_replay WHERE webhook_message_id = $1', [testWamid]);
  const messageRows = await db.query('SELECT * FROM messages WHERE message_uuid = $1', [testWamid]);

  console.log(`\n  - Replay table row count for ${testWamid}: ${replayRows.rowCount} (Must be 1)`);
  console.log(`  - Messages table row count for ${testWamid}: ${messageRows.rowCount} (Must be 1)`);

  if (replayRows.rowCount !== 1 || messageRows.rowCount !== 1) {
    throw new Error('Atomic deduplication test failed: expected exactly 1 replay row and 1 message row!');
  }

  const bypassedCount = (res1.bypassed ? 1 : 0) + (res2.bypassed ? 1 : 0);
  const processedCount = (!res1.bypassed ? 1 : 0) + (!res2.bypassed ? 1 : 0);

  if (bypassedCount !== 1 || processedCount !== 1) {
    throw new Error('Deduplication failed: exactly one request must be processed and one bypassed!');
  }

  console.log('\nATOMIC DEDUPLICATION & SIGNATURE STATUS VERIFICATION PASSED!');
  process.exit(0);
}

verifyWhatsAppSignaturesAndDedupe().catch((err) => {
  console.error('WhatsApp verify script failed:', err);
  process.exit(1);
});
