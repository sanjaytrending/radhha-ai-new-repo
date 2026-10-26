import { NextRequest } from 'next/server';
import { GET as cronGET } from '../src/app/api/cron/automation/route';
import { GET as whatsappGET } from '../src/app/api/whatsapp/webhook/route';
import { POST as paymentsPOST } from '../src/app/api/payments/webhook/route';

async function verifyRealRouteOutputs() {
  console.log('====================================================');
  console.log('   JJ NEXUS — REAL ROUTE OUTPUT VERIFICATION      ');
  console.log('====================================================\n');

  const validCronSecret = 'valid_long_cron_secret_string_32_chars_at_least_12345';
  process.env.CRON_SECRET = validCronSecret;
  process.env.WHATSAPP_VERIFY_TOKEN = 'test_verify_token_123';
  process.env.DATABASE_URL = process.env.DATABASE_URL || 'postgresql://postgres:postgres@localhost:5433/jjnexus_prod_test';

  // 1. cron/automation with empty UA and valid Bearer
  console.log('[1/4] Testing GET /api/cron/automation (Empty User-Agent + Valid Bearer)...');
  const reqEmptyUa = new NextRequest('http://localhost:3000/api/cron/automation', {
    headers: {
      authorization: `Bearer ${validCronSecret}`,
      'user-agent': ''
    }
  });
  const resEmptyUa = await cronGET(reqEmptyUa);
  const bodyEmptyUa = await resEmptyUa.json();
  console.log(`[HTTP Status]: ${resEmptyUa.status}`);
  console.log(`[JSON Output]:`, JSON.stringify(bodyEmptyUa, null, 2));

  // 2. cron/automation with curl UA and valid Bearer
  console.log('\n[2/4] Testing GET /api/cron/automation (User-Agent: curl/8.5.0 + Valid Bearer)...');
  const reqCurlUa = new NextRequest('http://localhost:3000/api/cron/automation', {
    headers: {
      authorization: `Bearer ${validCronSecret}`,
      'user-agent': 'curl/8.5.0'
    }
  });
  const resCurlUa = await cronGET(reqCurlUa);
  const bodyCurlUa = await resCurlUa.json();
  console.log(`[HTTP Status]: ${resCurlUa.status}`);
  console.log(`[JSON Output]:`, JSON.stringify(bodyCurlUa, null, 2));

  // 3. WhatsApp GET with curl UA
  console.log('\n[3/4] Testing GET /api/whatsapp/webhook (User-Agent: curl/8.5.0)...');
  const waReq = new Request('http://localhost:3000/api/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=test_verify_token_123&hub.challenge=CHALLENGE_12345', {
    method: 'GET',
    headers: {
      'user-agent': 'curl/8.5.0'
    }
  });
  const waRes = await whatsappGET(waReq);
  const waText = await waRes.text();
  console.log(`[HTTP Status]: ${waRes.status}`);
  console.log(`[Raw Response Body]: ${waText}`);

  // 4. Razorpay POST /api/payments/webhook with curl UA
  console.log('\n[4/4] Testing POST /api/payments/webhook (User-Agent: curl/8.5.0)...');
  const payReq = new Request('http://localhost:3000/api/payments/webhook', {
    method: 'POST',
    body: JSON.stringify({ event: 'payment.captured' }),
    headers: {
      'content-type': 'application/json',
      'user-agent': 'curl/8.5.0'
    }
  });
  const payRes = await paymentsPOST(payReq);
  const payBody = await payRes.json();
  console.log(`[HTTP Status]: ${payRes.status}`);
  console.log(`[JSON Output]:`, JSON.stringify(payBody, null, 2));

  console.log('\n====================================================');
  console.log('       REAL ROUTE OUTPUT VERIFICATION COMPLETED     ');
  console.log('====================================================');
}

verifyRealRouteOutputs().catch((err) => {
  console.error('[Route Verification Exception]:', err);
  process.exit(1);
});
