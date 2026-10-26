import { NextRequest } from 'next/server';
import { GET as cronGET } from '../src/app/api/cron/automation/route';
import { GET as whatsappGET, POST as whatsappPOST } from '../src/app/api/whatsapp/webhook/route';
import { POST as paymentsPOST } from '../src/app/api/payments/webhook/route';

async function runFailOpenTests() {
  console.log('====================================================');
  console.log('       JJ NEXUS — FAIL-OPEN SECURITY VERIFIER      ');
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

  // 1. Cron /api/cron/automation fail-open checks
  const origCronSecret = process.env.CRON_SECRET;

  // Test 1a: Unset CRON_SECRET -> 503
  delete process.env.CRON_SECRET;
  let req = new NextRequest('http://localhost:3000/api/cron/automation');
  let res = await cronGET(req);
  assert(res.status === 503, 'Cron GET with unset CRON_SECRET returns HTTP 503');

  // Test 1b: Short CRON_SECRET (<32 chars) -> 503
  process.env.CRON_SECRET = 'short_secret_key_123';
  req = new NextRequest('http://localhost:3000/api/cron/automation');
  res = await cronGET(req);
  assert(res.status === 503, 'Cron GET with short CRON_SECRET (<32 chars) returns HTTP 503');

  // Test 1c: "Bearer undefined" -> 401
  process.env.CRON_SECRET = 'valid_long_cron_secret_string_32_chars_at_least_12345';
  req = new NextRequest('http://localhost:3000/api/cron/automation', {
    headers: { authorization: 'Bearer undefined' }
  });
  res = await cronGET(req);
  assert(res.status === 401, 'Cron GET with "Bearer undefined" returns HTTP 401');

  process.env.CRON_SECRET = origCronSecret;

  // 2. WhatsApp GET /api/whatsapp/webhook fail-open checks
  const origVerifyToken = process.env.WHATSAPP_VERIFY_TOKEN;

  // Test 2a: Unset WHATSAPP_VERIFY_TOKEN -> 403
  delete process.env.WHATSAPP_VERIFY_TOKEN;
  let wReq = new Request('http://localhost:3000/api/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=test', { method: 'GET' });
  let wRes = await whatsappGET(wReq);
  assert(wRes.status === 403, 'WhatsApp GET with unset WHATSAPP_VERIFY_TOKEN returns HTTP 403');

  // Test 2b: Invalid mode (hub.mode != 'subscribe') -> 403
  process.env.WHATSAPP_VERIFY_TOKEN = 'test_token';
  wReq = new Request('http://localhost:3000/api/whatsapp/webhook?hub.mode=invalid&hub.verify_token=test_token', { method: 'GET' });
  wRes = await whatsappGET(wReq);
  assert(wRes.status === 403, 'WhatsApp GET with hub.mode != "subscribe" returns HTTP 403');

  // Test 2c: Empty token in request -> 403
  wReq = new Request('http://localhost:3000/api/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=', { method: 'GET' });
  wRes = await whatsappGET(wReq);
  assert(wRes.status === 403, 'WhatsApp GET with empty verify_token returns HTTP 403');

  process.env.WHATSAPP_VERIFY_TOKEN = origVerifyToken;

  // 3. Razorpay POST /api/payments/webhook fail-open checks
  const origRazorSecret = process.env.RAZORPAY_WEBHOOK_SECRET;

  // Test 3a: Missing signature header -> 400
  process.env.RAZORPAY_WEBHOOK_SECRET = 'secret123';
  let pReq = new Request('http://localhost:3000/api/payments/webhook', {
    method: 'POST',
    body: JSON.stringify({ event: 'payment.captured' }),
    headers: { 'content-type': 'application/json' }
  });
  let pRes = await paymentsPOST(pReq);
  assert(pRes.status === 400, 'Razorpay POST without x-razorpay-signature header returns HTTP 400');

  // Test 3b: Missing server secret env var -> 400
  delete process.env.RAZORPAY_WEBHOOK_SECRET;
  pReq = new Request('http://localhost:3000/api/payments/webhook', {
    method: 'POST',
    body: JSON.stringify({ event: 'payment.captured' }),
    headers: { 'content-type': 'application/json', 'x-razorpay-signature': 'sig123' }
  });
  pRes = await paymentsPOST(pReq);
  assert(pRes.status === 400, 'Razorpay POST with unset RAZORPAY_WEBHOOK_SECRET returns HTTP 400');

  process.env.RAZORPAY_WEBHOOK_SECRET = origRazorSecret;

  // 4. WhatsApp POST /api/whatsapp/webhook fail-open checks
  const origAppSecret = process.env.WHATSAPP_APP_SECRET;
  const origDevMode = process.env.WHATSAPP_DEV_MODE;
  process.env.WHATSAPP_DEV_MODE = 'false';

  // Test 4a: Missing signature header in production -> 401
  process.env.WHATSAPP_APP_SECRET = 'app_secret_123';
  let waPostReq = new Request('http://localhost:3000/api/whatsapp/webhook', {
    method: 'POST',
    body: JSON.stringify({ object: 'whatsapp_business_account' }),
    headers: { 'content-type': 'application/json' }
  });
  let waPostRes = await whatsappPOST(waPostReq);
  assert(waPostRes.status === 401, 'WhatsApp POST without x-hub-signature-256 header returns HTTP 401');

  // Test 4b: Unset WHATSAPP_APP_SECRET -> 401
  delete process.env.WHATSAPP_APP_SECRET;
  waPostReq = new Request('http://localhost:3000/api/whatsapp/webhook', {
    method: 'POST',
    body: JSON.stringify({ object: 'whatsapp_business_account' }),
    headers: { 'content-type': 'application/json', 'x-hub-signature-256': 'sha256=123456' }
  });
  waPostRes = await whatsappPOST(waPostReq);
  assert(waPostRes.status === 401, 'WhatsApp POST with unset WHATSAPP_APP_SECRET returns HTTP 401');

  process.env.WHATSAPP_APP_SECRET = origAppSecret;
  process.env.WHATSAPP_DEV_MODE = origDevMode;

  console.log(`\nResults: ${passed}/${total} fail-open tests PASSED.`);
  if (passed !== total) {
    process.exit(1);
  }
}

runFailOpenTests().catch((err) => {
  console.error('[Fail-Open Verifier Exception]:', err);
  process.exit(1);
});
