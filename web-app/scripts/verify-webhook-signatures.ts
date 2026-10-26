if (!process.env.DATABASE_URL) {
  process.env.DATABASE_URL = 'postgresql://postgres:password@localhost:5432/jjnexus_utf8_test';
}

import crypto from 'crypto';
import { POST as paymentsPOST } from '../src/app/api/payments/webhook/route';
import { POST as whatsappPOST } from '../src/app/api/whatsapp/webhook/route';

async function testWebhookSignatures() {
  console.log('====================================================');
  console.log('   JJ NEXUS — WEBHOOK HMAC SIGNATURE & REPLAY TEST  ');
  console.log('====================================================\n');

  let passed = 0;
  let total = 0;

  function assert(condition: boolean, msg: string) {
    total++;
    if (condition) {
      console.log(`[PASS] ${msg}`);
      passed++;
    } else {
      console.error(`[FAIL] ${msg}`);
    }
  }

  // Set test environment secrets & DB URL
  if (!process.env.DATABASE_URL) {
    process.env.DATABASE_URL = 'postgresql://postgres:password@localhost:5432/jjnexus_utf8_test';
  }
  const origRazorSecret = process.env.RAZORPAY_WEBHOOK_SECRET;
  const origAppSecret = process.env.WHATSAPP_APP_SECRET;
  const origDevMode = process.env.WHATSAPP_DEV_MODE;

  const testRazorSecret = 'test_razorpay_webhook_secret_key_12345';
  const testAppSecret = 'test_whatsapp_app_secret_key_1234567';

  process.env.RAZORPAY_WEBHOOK_SECRET = testRazorSecret;
  process.env.WHATSAPP_APP_SECRET = testAppSecret;
  process.env.WHATSAPP_DEV_MODE = 'false'; // enforce signature check

  // ----------------------------------------------------
  // PART 1: RAZORPAY WEBHOOK TESTS
  // ----------------------------------------------------
  console.log('[PART 1] Razorpay Webhook Signature & Replay Tests');

  const razorPayload = JSON.stringify({
    event: 'payment.captured',
    payload: { payment: { entity: { id: 'pay_test123', order_id: 'order_test123', amount: 50000, method: 'card' } } }
  });

  const validRazorSig = crypto.createHmac('sha256', testRazorSecret).update(razorPayload).digest('hex');
  const eventId = `evt_test_${Date.now()}_${Math.random().toString(36).substring(7)}`;

  // Test 1a: Valid Razorpay HMAC Signature Accepted
  let rReq = new Request('http://localhost:3000/api/payments/webhook', {
    method: 'POST',
    body: razorPayload,
    headers: {
      'content-type': 'application/json',
      'x-razorpay-signature': validRazorSig,
      'x-razorpay-event-id': eventId
    }
  });
  let rRes = await paymentsPOST(rReq);
  let rBody = await rRes.json();
  assert(rRes.status === 200 && rBody.success === true, `Valid Razorpay HMAC accepted (HTTP 200)`);

  // Test 1b: Tampered Body Rejected
  const tamperedRazorPayload = JSON.stringify({
    event: 'payment.captured',
    payload: { payment: { entity: { id: 'pay_test123', order_id: 'order_test123', amount: 100, method: 'card' } } }
  });
  let tamperedReq = new Request('http://localhost:3000/api/payments/webhook', {
    method: 'POST',
    body: tamperedRazorPayload,
    headers: {
      'content-type': 'application/json',
      'x-razorpay-signature': validRazorSig, // signature for original payload
      'x-razorpay-event-id': `evt_tampered_${Date.now()}`
    }
  });
  let tamperedRes = await paymentsPOST(tamperedReq);
  assert(tamperedRes.status === 400, `Tampered body rejected (HTTP 400 Invalid signature)`);

  // Test 1c: Replayed Event is a No-Op
  let replayReq = new Request('http://localhost:3000/api/payments/webhook', {
    method: 'POST',
    body: razorPayload,
    headers: {
      'content-type': 'application/json',
      'x-razorpay-signature': validRazorSig,
      'x-razorpay-event-id': eventId // Same eventId as Test 1a
    }
  });
  let replayRes = await paymentsPOST(replayReq);
  let replayBody = await replayRes.json();
  assert(replayRes.status === 200 && replayBody.message === 'Event already processed.', `Replayed Razorpay event is a no-op (Event already processed)`);


  // ----------------------------------------------------
  // PART 2: WHATSAPP WEBHOOK TESTS
  // ----------------------------------------------------
  console.log('\n[PART 2] WhatsApp Webhook Signature & Replay Tests');

  const statusMsgId = `wamid.HBgL_${Date.now()}_${Math.random().toString(36).substring(7)}`;
  const waPayload = JSON.stringify({
    object: 'whatsapp_business_account',
    entry: [{
      id: 'entry_123',
      changes: [{
        value: {
          messaging_product: 'whatsapp',
          metadata: { display_phone_number: '1234567890', phone_number_id: 'pn_123' },
          statuses: [{ id: statusMsgId, status: 'delivered', timestamp: '1700000000', recipient_id: '12345' }]
        },
        field: 'messages'
      }]
    }]
  });

  const validWaSig = 'sha256=' + crypto.createHmac('sha256', testAppSecret).update(waPayload).digest('hex');

  // Test 2a: Valid WhatsApp SHA256 Signature Accepted
  let waReq = new Request('http://localhost:3000/api/whatsapp/webhook', {
    method: 'POST',
    body: waPayload,
    headers: {
      'content-type': 'application/json',
      'x-hub-signature-256': validWaSig
    }
  });
  let waRes = await whatsappPOST(waReq);
  let waBody = await waRes.json();
  assert(waRes.status === 200 && waBody.success === true, `Valid WhatsApp sha256= signature accepted (HTTP 200)`);

  // Test 2b: Tampered Body Rejected
  const tamperedWaPayload = JSON.stringify({
    object: 'whatsapp_business_account',
    entry: [{ id: 'hacked_entry' }]
  });
  let waTamperedReq = new Request('http://localhost:3000/api/whatsapp/webhook', {
    method: 'POST',
    body: tamperedWaPayload,
    headers: {
      'content-type': 'application/json',
      'x-hub-signature-256': validWaSig // signature for original payload
    }
  });
  let waTamperedRes = await whatsappPOST(waTamperedReq);
  assert(waTamperedRes.status === 403, `Tampered WhatsApp body rejected (HTTP 403 Forbidden)`);

  // Test 2c: Replayed Event is a No-Op
  let waReplayReq = new Request('http://localhost:3000/api/whatsapp/webhook', {
    method: 'POST',
    body: waPayload,
    headers: {
      'content-type': 'application/json',
      'x-hub-signature-256': validWaSig
    }
  });
  let waReplayRes = await whatsappPOST(waReplayReq);
  let waReplayBody = await waReplayRes.json();
  assert(waReplayRes.status === 200 && (waReplayBody.message?.includes('duplicate') || waReplayBody.message?.includes('processed')), `Replayed WhatsApp event is a no-op (${waReplayBody.message})`);

  // Restore env vars
  process.env.RAZORPAY_WEBHOOK_SECRET = origRazorSecret;
  process.env.WHATSAPP_APP_SECRET = origAppSecret;
  process.env.WHATSAPP_DEV_MODE = origDevMode;

  console.log(`\n====================================================`);
  console.log(`Results: ${passed}/${total} webhook signature tests PASSED.`);
  console.log(`====================================================\n`);

  if (passed !== total) process.exit(1);
}

testWebhookSignatures().catch((err) => {
  console.error('[Webhook Signature Test Error]:', err);
  process.exit(1);
});
