/**
 * JJ NEXUS — Environment Variable Validation Script
 * 
 * Validates that all required environment variables are present and correctly
 * formatted for the target environment (development or production).
 * 
 * Usage:
 *   npx tsx scripts/validate-env.ts              # validate for current NODE_ENV
 *   npx tsx scripts/validate-env.ts --production  # validate for production
 * 
 * IMPORTANT: This script NEVER prints secret values.
 */

import fs from 'fs';
import path from 'path';

function loadEnvFile(filename: string) {
  const filepath = path.join(process.cwd(), filename);
  if (fs.existsSync(filepath)) {
    const content = fs.readFileSync(filepath, 'utf8');
    content.split('\n').forEach((line) => {
      const match = line.match(/^\s*([\w.-]+)\s*=\s*(.*)?\s*$/);
      if (match) {
        const key = match[1];
        let value = match[2] || '';
        if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
          value = value.substring(1, value.length - 1);
        }
        // Preserve external/CI env vars — only populate if undefined or empty string
        if (process.env[key] === undefined || process.env[key] === '') {
          process.env[key] = value.trim();
        }
      }
    });
  }
}

loadEnvFile('.env.local');
loadEnvFile('.env');

const isProduction = process.argv.includes('--production') || process.env.NODE_ENV === 'production';
const env = process.env;

type Status = 'PRESENT' | 'MISSING' | 'PLACEHOLDER' | 'INVALID_FORMAT' | 'NOT_REQUIRED';

interface Check {
  name: string;
  status: Status;
  detail?: string;
}

const results: Check[] = [];

function check(
  name: string,
  opts: { required?: boolean; secret?: boolean; mustBeHttps?: boolean; noLocalhost?: boolean }
): void {
  const value = env[name];
  const { required = true, secret = false, mustBeHttps = false, noLocalhost = false } = opts;

  if (!value || value.trim() === '') {
    results.push({ name, status: required ? 'MISSING' : 'NOT_REQUIRED' });
    return;
  }

  // Check for common placeholder patterns
  const placeholders = [
    'your_', 'your-', 'generate_a_', 'placeholder', 'example', 'xxx',
    'changeme', 'TODO', 'FIXME', 'replace_this'
  ];
  if (placeholders.some(p => value.toLowerCase().includes(p))) {
    results.push({ name, status: 'PLACEHOLDER', detail: 'Value appears to be a placeholder' });
    return;
  }

  // Production-specific checks
  if (isProduction) {
    if (mustBeHttps && !value.startsWith('https://')) {
      results.push({ name, status: 'INVALID_FORMAT', detail: 'Must use HTTPS in production' });
      return;
    }
    if (noLocalhost && (value.includes('localhost') || value.includes('127.0.0.1'))) {
      results.push({ name, status: 'INVALID_FORMAT', detail: 'Must not use localhost in production' });
      return;
    }
  }

  results.push({ name, status: 'PRESENT' });
}

// ── Core / Critical ───────────────────────────────────────
check('DATABASE_URL',                  { required: true, secret: true, noLocalhost: true });
check('NEXTAUTH_SECRET',               { required: true, secret: true });
check('NEXTAUTH_URL',                  { required: true, mustBeHttps: true, noLocalhost: true });
check('JWT_SECRET',                    { required: true, secret: true });
check('INTERNAL_API_SECRET',           { required: true, secret: true });
check('ENCRYPTION_KEY',                { required: true, secret: true });

// ── AI Providers ──────────────────────────────────────────
const allowMock = env.AI_ALLOW_MOCK_FALLBACK === 'true' || env.AI_ALLOW_MOCK_FALLBACK === '1';
const requireAiKey = isProduction && !allowMock;
check('GEMINI_API_KEY',                { required: requireAiKey, secret: true });
check('OPENAI_API_KEY',                { required: false, secret: true });
check('OPENROUTER_API_KEY',            { required: false, secret: true });
check('GROQ_API_KEY',                  { required: false, secret: true });
check('XAI_API_KEY',                   { required: false, secret: true });

// ── Database / Storage ────────────────────────────────────
check('SUPABASE_URL',                  { required: false, mustBeHttps: true });
check('SUPABASE_SERVICE_ROLE_KEY',     { required: false, secret: true });

// ── Redis ─────────────────────────────────────────────────
check('REDIS_URL',                     { required: false, noLocalhost: true });

// ── WebSocket ─────────────────────────────────────────────
check('NEXT_PUBLIC_SOCKET_SERVER_URL', { required: isProduction, mustBeHttps: true, noLocalhost: true });
check('RELAY_SECRET',                  { required: isProduction, secret: true });

// ── Payments (Razorpay) ───────────────────────────────────
check('RAZORPAY_KEY_ID',              { required: false });
check('RAZORPAY_KEY_SECRET',          { required: false, secret: true });
check('RAZORPAY_WEBHOOK_SECRET',      { required: false, secret: true });

// ── Email ─────────────────────────────────────────────────
check('EMAIL_FROM',                    { required: false });
check('SMTP_HOST',                     { required: false, noLocalhost: true });
check('RESEND_API_KEY',                { required: false, secret: true });

// ── WhatsApp ──────────────────────────────────────────────
check('WHATSAPP_ACCESS_TOKEN',         { required: false, secret: true });
check('WHATSAPP_PHONE_NUMBER_ID',      { required: false });
check('WHATSAPP_VERIFY_TOKEN',         { required: false, secret: true });
check('WHATSAPP_APP_SECRET',           { required: false, secret: true });

// ── Sentry ────────────────────────────────────────────────
check('SENTRY_DSN',                    { required: false });

// ── Report ────────────────────────────────────────────────
console.log('\n=====================================================');
console.log(`  JJ NEXUS — Environment Validation (${isProduction ? 'PRODUCTION' : 'DEVELOPMENT'})`);
console.log('=====================================================\n');

const missing = results.filter(r => r.status === 'MISSING');
const invalid = results.filter(r => r.status === 'INVALID_FORMAT');
const placeholder = results.filter(r => r.status === 'PLACEHOLDER');
const present = results.filter(r => r.status === 'PRESENT');
const notRequired = results.filter(r => r.status === 'NOT_REQUIRED');

for (const r of results) {
  const icon = r.status === 'PRESENT' ? '✅' :
               r.status === 'NOT_REQUIRED' ? '⬜' :
               r.status === 'MISSING' ? '❌' :
               r.status === 'PLACEHOLDER' ? '⚠️' : '🔴';
  const detail = r.detail ? ` — ${r.detail}` : '';
  console.log(`  ${icon}  ${r.name.padEnd(38)} ${r.status}${detail}`);
}

console.log('\n-----------------------------------------------------');
console.log(`  PRESENT: ${present.length}   MISSING: ${missing.length}   INVALID: ${invalid.length}   PLACEHOLDER: ${placeholder.length}   NOT REQUIRED: ${notRequired.length}`);
console.log('-----------------------------------------------------\n');

if (missing.length > 0 || invalid.length > 0) {
  console.error('❌  Validation FAILED — fix the issues above before deploying.\n');
  process.exit(1);
} else if (placeholder.length > 0) {
  console.warn('⚠️   Validation passed with warnings — placeholder values detected.\n');
  process.exit(0);
} else {
  console.log('✅  Validation PASSED — all required variables configured.\n');
  process.exit(0);
}
