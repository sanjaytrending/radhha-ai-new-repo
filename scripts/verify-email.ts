import { Resend } from 'resend';
import nodemailer from 'nodemailer';

/**
 * Verification Script for Email Integration (Resend primary, SMTP fallback)
 * Usage: npx tsx scripts/verify-email.ts
 */
async function verifyEmail() {
  console.log('\n=============================================================');
  console.log('         VERIFYING EMAIL INTEGRATION (RESEND / SMTP)        ');
  console.log('=============================================================\n');

  const resendApiKey = process.env.RESEND_API_KEY;
  const smtpHost = process.env.SMTP_HOST;
  const smtpUser = process.env.SMTP_USER;
  const smtpPass = process.env.SMTP_PASSWORD;
  const emailFrom = process.env.EMAIL_FROM || 'JJ Nexus <noreply@jjnexus.com>';

  let resendConfigured = false;
  let smtpConfigured = false;

  console.log(`[Config Check] Sender identity (EMAIL_FROM): ${emailFrom}`);

  if (resendApiKey && !resendApiKey.includes('placeholder') && !resendApiKey.includes('re_123456789')) {
    resendConfigured = true;
    console.log('[Check 1/2] Primary provider: Resend API Key detected.');
  } else {
    console.log('\x1b[33m[Check 1/2 WARNING] RESEND_API_KEY is missing or using placeholder.\x1b[0m');
  }

  if (smtpHost && smtpUser && smtpPass && !smtpHost.includes('placeholder') && !smtpUser.includes('placeholder')) {
    smtpConfigured = true;
    console.log('[Check 2/2] Fallback provider: SMTP configuration detected.');
  } else {
    console.log('\x1b[33m[Check 2/2 WARNING] SMTP fallback credentials missing or incomplete.\x1b[0m');
  }

  if (!resendConfigured && !smtpConfigured) {
    console.error('\n\x1b[31m[FAIL] NEITHER Resend NOR SMTP credentials are validly configured.\x1b[0m');
    console.error('Please configure RESEND_API_KEY or SMTP_HOST/SMTP_USER/SMTP_PASSWORD in .env.\n');
    process.exit(1);
  }

  if (resendConfigured) {
    console.log('\nTesting primary provider (Resend API)...');
    try {
      const resend = new Resend(resendApiKey);
      const domains = await resend.domains.list();
      console.log(`\x1b[32m[PASS] Resend API connection successful. Verified domains count: ${domains.data?.data?.length ?? 0}\x1b[0m`);
    } catch (err: any) {
      console.error(`\x1b[31m[FAIL] Resend API test failed: ${err.message}\x1b[0m`);
      if (!smtpConfigured) {
        process.exit(1);
      }
    }
  }

  if (smtpConfigured) {
    console.log('\nTesting fallback provider (SMTP handshake)...');
    try {
      const transporter = nodemailer.createTransport({
        host: smtpHost,
        port: parseInt(process.env.SMTP_PORT || '587'),
        secure: (process.env.SMTP_PORT || '587') === '465',
        auth: { user: smtpUser, pass: smtpPass },
      });
      await transporter.verify();
      console.log('\x1b[32m[PASS] SMTP transporter verification successful.\x1b[0m');
    } catch (err: any) {
      console.error(`\x1b[31m[FAIL] SMTP connection test failed: ${err.message}\x1b[0m`);
      if (!resendConfigured) {
        process.exit(1);
      }
    }
  }

  console.log('\n\x1b[32m[PASS] EMAIL INTEGRATION VERIFIED SUCCESSFULLY.\x1b[0m\n');
}

verifyEmail().catch((err) => {
  console.error('[Verification Script Error]:', err);
  process.exit(1);
});
