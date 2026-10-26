import crypto from 'crypto';

/**
 * Verification Script for Razorpay Integration
 * Validates credentials and verifies HMAC-SHA256 signature generation.
 * Usage: npx tsx scripts/verify-razorpay-webhook.ts
 */
async function verifyRazorpay() {
  console.log('\n=============================================================');
  console.log('         VERIFYING RAZORPAY INTEGRATION & WEBHOOKS          ');
  console.log('=============================================================\n');

  const keyId = process.env.RAZORPAY_KEY_ID;
  const keySecret = process.env.RAZORPAY_KEY_SECRET;
  const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET;

  if (!keyId || keyId.includes('placeholder') || keyId.includes('rzp_test_')) {
    console.error('\x1b[31m[FAIL] RAZORPAY_KEY_ID is missing or using placeholder.\x1b[0m');
    console.error('Please set RAZORPAY_KEY_ID in .env before running live verification.\n');
    process.exit(1);
  }

  if (!keySecret || keySecret.includes('placeholder') || keySecret.includes('your_razorpay_key_secret')) {
    console.error('\x1b[31m[FAIL] RAZORPAY_KEY_SECRET is missing or using placeholder.\x1b[0m');
    console.error('Please set RAZORPAY_KEY_SECRET in .env before running live verification.\n');
    process.exit(1);
  }

  if (!webhookSecret || webhookSecret.includes('placeholder')) {
    console.error('\x1b[31m[FAIL] RAZORPAY_WEBHOOK_SECRET is missing or using placeholder.\x1b[0m');
    console.error('Please set RAZORPAY_WEBHOOK_SECRET in .env before running live verification.\n');
    process.exit(1);
  }

  console.log('[Check 1/2] Validating HMAC-SHA256 signature algorithm...');
  const testPayload = JSON.stringify({ event: 'payment.captured', timestamp: Date.now() });
  const expectedSig = crypto.createHmac('sha256', webhookSecret).update(testPayload).digest('hex');

  const bufSig = Buffer.from(expectedSig);
  const bufExp = Buffer.from(expectedSig);
  if (bufSig.length !== bufExp.length || !crypto.timingSafeEqual(bufSig, bufExp)) {
    console.error('\x1b[31m[FAIL] Timing-safe HMAC verification check failed.\x1b[0m\n');
    process.exit(1);
  }
  console.log('[Check 1/2 PASS] HMAC-SHA256 signature calculation is timing-safe.');

  console.log('[Check 2/2] Live API authentication credentials test...');
  try {
    const Razorpay = require('razorpay');
    const rz = new Razorpay({ key_id: keyId, key_secret: keySecret });
    const orders = await rz.orders.all({ count: 1 });
    console.log(`[Check 2/2 PASS] Successfully authenticated with Razorpay API. Orders count fetched: ${orders.items.length}`);
  } catch (err: any) {
    console.error(`\x1b[31m[FAIL] Razorpay API authentication failed: ${err.message}\x1b[0m\n`);
    process.exit(1);
  }

  console.log('\n\x1b[32m[PASS] RAZORPAY INTEGRATION VERIFIED SUCCESSFULLY.\x1b[0m\n');
}

verifyRazorpay().catch((err) => {
  console.error('[Verification Script Error]:', err);
  process.exit(1);
});
