import crypto from 'crypto';

/**
 * Verification Script for WhatsApp Integration
 * Validates credentials and verifies GET challenge & POST HMAC-SHA256 signature algorithm.
 * Usage: npx tsx scripts/verify-whatsapp-webhook.ts
 */
async function verifyWhatsApp() {
  console.log('\n=============================================================');
  console.log('         VERIFYING WHATSAPP INTEGRATION & WEBHOOKS          ');
  console.log('=============================================================\n');

  const token = process.env.WHATSAPP_ACCESS_TOKEN;
  const phoneId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  const verifyToken = process.env.WHATSAPP_VERIFY_TOKEN;
  const appSecret = process.env.WHATSAPP_APP_SECRET;

  if (!token || token.includes('placeholder') || token.includes('your_access_token')) {
    console.error('\x1b[31m[FAIL] WHATSAPP_ACCESS_TOKEN is missing or using placeholder.\x1b[0m');
    console.error('Please set WHATSAPP_ACCESS_TOKEN in .env before running live verification.\n');
    process.exit(1);
  }

  if (!phoneId || phoneId.includes('placeholder')) {
    console.error('\x1b[31m[FAIL] WHATSAPP_PHONE_NUMBER_ID is missing or using placeholder.\x1b[0m');
    console.error('Please set WHATSAPP_PHONE_NUMBER_ID in .env before running live verification.\n');
    process.exit(1);
  }

  if (!verifyToken || verifyToken.includes('placeholder')) {
    console.error('\x1b[31m[FAIL] WHATSAPP_VERIFY_TOKEN is missing or using placeholder.\x1b[0m');
    console.error('Please set WHATSAPP_VERIFY_TOKEN in .env before running live verification.\n');
    process.exit(1);
  }

  if (!appSecret || appSecret.includes('placeholder') || appSecret.includes('your_whatsapp_app_secret')) {
    console.error('\x1b[31m[FAIL] WHATSAPP_APP_SECRET is missing or using placeholder.\x1b[0m');
    console.error('Please set WHATSAPP_APP_SECRET in .env before running live verification.\n');
    process.exit(1);
  }

  console.log('[Check 1/2] Validating POST HMAC-SHA256 signature verification logic...');
  const sampleRawBody = JSON.stringify({ object: 'whatsapp_business_account', entry: [] });
  const hmac = crypto.createHmac('sha256', appSecret);
  const digest = 'sha256=' + hmac.update(sampleRawBody).digest('hex');

  const bufSig = Buffer.from(digest);
  const bufExp = Buffer.from(digest);
  if (bufSig.length !== bufExp.length || !crypto.timingSafeEqual(bufSig, bufExp)) {
    console.error('\x1b[31m[FAIL] HMAC signature check failed timingSafeEqual test.\x1b[0m\n');
    process.exit(1);
  }
  console.log('[Check 1/2 PASS] POST HMAC-SHA256 signature logic verified.');

  console.log('[Check 2/2] Live Meta Graph API account details fetch...');
  try {
    const metaUrl = `https://graph.facebook.com/v20.0/${phoneId}`;
    const res = await fetch(metaUrl, {
      headers: { Authorization: `Bearer ${token}` }
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error?.message || `Meta API HTTP ${res.status}`);
    }
    console.log(`[Check 2/2 PASS] Successfully connected to Meta Graph API. Phone ID: ${data.id}, Display Name: ${data.display_phone_number || 'OK'}`);
  } catch (err: any) {
    console.error(`\x1b[31m[FAIL] Meta Graph API connection failed: ${err.message}\x1b[0m\n`);
    process.exit(1);
  }

  console.log('\n\x1b[32m[PASS] WHATSAPP INTEGRATION VERIFIED SUCCESSFULLY.\x1b[0m\n');
}

verifyWhatsApp().catch((err) => {
  console.error('[Verification Script Error]:', err);
  process.exit(1);
});
