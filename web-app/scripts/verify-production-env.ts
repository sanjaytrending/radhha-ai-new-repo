/**
 * verify-production-env.ts
 * Checks all required environment variables and external service connectivity
 * before deploying to production. Run with: npx tsx scripts/verify-production-env.ts
 */
import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });

interface CheckResult {
  name: string;
  status: 'PASS' | 'FAIL' | 'WARN';
  detail: string;
}

const results: CheckResult[] = [];

function check(name: string, condition: boolean, detail: string, severity: 'PASS' | 'FAIL' | 'WARN' = 'FAIL') {
  results.push({ name, status: condition ? 'PASS' : severity, detail });
}

// ── 1. Core Required Keys ───────────────────────────────────────────────────
check('DATABASE_URL', !!process.env.DATABASE_URL, process.env.DATABASE_URL ? 'Set ✓' : 'NOT SET — app cannot start without DB');
check('NEXTAUTH_SECRET', !!process.env.NEXTAUTH_SECRET && process.env.NEXTAUTH_SECRET.length >= 32, process.env.NEXTAUTH_SECRET ? `Length: ${process.env.NEXTAUTH_SECRET.length} chars` : 'NOT SET or too short');
check('NEXTAUTH_URL', !!process.env.NEXTAUTH_URL && !process.env.NEXTAUTH_URL.includes('localhost'), process.env.NEXTAUTH_URL || 'NOT SET');
check('JWT_SECRET', !!process.env.JWT_SECRET && process.env.JWT_SECRET.length >= 32, process.env.JWT_SECRET ? `Length: ${process.env.JWT_SECRET.length} chars` : 'NOT SET or too short');
check('ENCRYPTION_KEY', !!process.env.ENCRYPTION_KEY, process.env.ENCRYPTION_KEY ? 'Set ✓' : 'NOT SET');
check('INTERNAL_API_SECRET', !!process.env.INTERNAL_API_SECRET, process.env.INTERNAL_API_SECRET ? 'Set ✓' : 'NOT SET');
check('RELAY_SECRET', !!process.env.RELAY_SECRET, process.env.RELAY_SECRET ? 'Set ✓' : 'NOT SET');

// ── 2. AI Providers ─────────────────────────────────────────────────────────
const hasGemini = !!process.env.GEMINI_API_KEY && !process.env.GEMINI_API_KEY.includes('placeholder') && process.env.GEMINI_API_KEY.startsWith('AI');
const hasOpenRouter = !!process.env.OPENROUTER_API_KEY && process.env.OPENROUTER_API_KEY.length > 20;
const hasOpenAI = !!process.env.OPENAI_API_KEY && process.env.OPENAI_API_KEY.startsWith('sk-');
const hasGroq = !!process.env.GROQ_API_KEY && process.env.GROQ_API_KEY.length > 20;

check('GEMINI_API_KEY (primary)', hasGemini, hasGemini ? 'Real key ✓' : 'Missing or placeholder');
check('OPENROUTER_API_KEY (fallback)', hasOpenRouter, hasOpenRouter ? 'Real key ✓' : 'Missing — Gemini 429 will have no fallback', 'WARN');
check('At least 1 AI provider', hasGemini || hasOpenAI || hasGroq || hasOpenRouter, 'Checked Gemini, OpenAI, OpenRouter, Groq');

// ── 3. Storage ──────────────────────────────────────────────────────────────
const hasSupabaseUrl = !!process.env.SUPABASE_URL && !process.env.SUPABASE_URL.includes('your-project') && process.env.SUPABASE_URL.includes('.supabase.co');
const hasSupabaseKey = !!process.env.SUPABASE_SERVICE_ROLE_KEY && process.env.SUPABASE_SERVICE_ROLE_KEY.startsWith('eyJ');
check('SUPABASE_URL', hasSupabaseUrl, hasSupabaseUrl ? process.env.SUPABASE_URL! : 'NOT SET — uploads will go to ephemeral /tmp on Vercel');
check('SUPABASE_SERVICE_ROLE_KEY', hasSupabaseKey, hasSupabaseKey ? 'JWT key detected ✓' : 'NOT SET — file uploads will fail in production');

// ── 4. Optional but recommended ─────────────────────────────────────────────
const hasRedis = !!process.env.REDIS_URL && process.env.REDIS_URL.startsWith('redis');
check('REDIS_URL', hasRedis, hasRedis ? process.env.REDIS_URL! : 'Not set — conversation context uses DB fallback (acceptable)', 'WARN');

const hasEmbeddingProvider = !!process.env.EMBEDDING_PROVIDER;
check('EMBEDDING_PROVIDER', hasEmbeddingProvider, hasEmbeddingProvider ? process.env.EMBEDDING_PROVIDER! : 'Not set — will auto-detect from Gemini key (acceptable)', 'WARN');

const hasWhatsApp = !!process.env.WHATSAPP_APP_SECRET && process.env.WHATSAPP_APP_SECRET !== 'your_whatsapp_app_secret';
check('WHATSAPP_APP_SECRET', hasWhatsApp, hasWhatsApp ? 'Set ✓' : 'Not configured — WhatsApp bot will not work', 'WARN');

check('WHATSAPP_DEV_MODE=false', process.env.WHATSAPP_DEV_MODE !== 'true', process.env.WHATSAPP_DEV_MODE === 'true' ? 'WARNING: Dev mode ON — mock responses will be sent!' : 'Correctly false ✓');
check('EMAIL_DEV_MODE=false', process.env.EMAIL_DEV_MODE !== 'true', process.env.EMAIL_DEV_MODE === 'true' ? 'WARNING: Dev mode ON — emails not actually sent' : 'Correctly false ✓', 'WARN');

// ── 5. Live DB connectivity ──────────────────────────────────────────────────
async function checkDatabase() {
  try {
    const { Pool } = await import('pg');
    const pool = new Pool({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 5000 });
    const client = await pool.connect();
    const res = await client.query('SELECT COUNT(*) FROM hotels');
    const hotelCount = parseInt(res.rows[0].count);
    client.release();
    await pool.end();
    results.push({ name: 'DB connectivity', status: 'PASS', detail: `Connected ✓ — ${hotelCount} hotels in DB` });
    
    // Check hotel model_config
    const pool2 = new Pool({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 5000 });
    const c2 = await pool2.connect();
    const configCheck = await c2.query(`SELECT name, model_config FROM hotels WHERE model_config IS NULL OR (model_config->>'provider') IS NULL`);
    c2.release();
    await pool2.end();
    if (configCheck.rowCount && configCheck.rowCount > 0) {
      results.push({ name: 'Hotel model_config', status: 'FAIL', detail: `${configCheck.rowCount} hotels have no model_config — run fix-hotel-model-config.ts` });
    } else {
      results.push({ name: 'Hotel model_config', status: 'PASS', detail: 'All hotels have model_config ✓' });
    }
  } catch (err: any) {
    results.push({ name: 'DB connectivity', status: 'FAIL', detail: `Cannot connect: ${err.message}` });
  }
}

// ── 6. Supabase storage connectivity ────────────────────────────────────────
async function checkSupabase() {
  if (!hasSupabaseUrl || !hasSupabaseKey) {
    results.push({ name: 'Supabase storage', status: 'WARN', detail: 'Skipped — credentials not configured' });
    return;
  }
  try {
    const { createClient } = await import('@supabase/supabase-js');
    const sb = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
      auth: { persistSession: false, autoRefreshToken: false }
    });
    const { data, error } = await sb.storage.listBuckets();
    if (error) throw error;
    const bucketNames = (data || []).map((b: any) => b.name);
    const hasDocuments = bucketNames.includes('documents') || bucketNames.includes('knowledge-documents');
    const hasRoomAssets = bucketNames.includes('room-assets');
    results.push({
      name: 'Supabase storage',
      status: hasDocuments && hasRoomAssets ? 'PASS' : 'WARN',
      detail: hasDocuments && hasRoomAssets
        ? `Connected ✓ — buckets: ${bucketNames.join(', ')}`
        : `Connected but missing buckets. Found: ${bucketNames.join(', ') || 'none'}. Run: npx tsx scripts/init-supabase-buckets.ts`
    });
  } catch (err: any) {
    results.push({ name: 'Supabase storage', status: 'FAIL', detail: `Cannot connect: ${err.message}` });
  }
}

// ── Run all checks ───────────────────────────────────────────────────────────
async function main() {
  console.log('=== Production Environment Verification ===\n');

  await checkDatabase();
  await checkSupabase();

  // Print results
  const pass = results.filter(r => r.status === 'PASS').length;
  const warn = results.filter(r => r.status === 'WARN').length;
  const fail = results.filter(r => r.status === 'FAIL').length;

  for (const r of results) {
    const icon = r.status === 'PASS' ? '✅' : r.status === 'WARN' ? '⚠️ ' : '❌';
    console.log(`${icon} [${r.status}] ${r.name}: ${r.detail}`);
  }

  console.log(`\n=== Summary ===`);
  console.log(`PASS: ${pass}  WARN: ${warn}  FAIL: ${fail}`);

  if (fail > 0) {
    console.log('\n❌ NOT READY FOR PRODUCTION — fix all FAIL items above.');
    process.exit(1);
  } else if (warn > 0) {
    console.log('\n⚠️  WARNINGS PRESENT — review before deploying.');
  } else {
    console.log('\n✅ ALL CHECKS PASSED — ready for production.');
  }
}

main().catch(console.error);
