// Script to run migrations 072 + 073 to fix login permissions and deprecated Gemini models.
// Tries multiple Supabase connection patterns to find a working one.
const { Pool } = require('pg');
const fs = require('fs');
const path = require('path');

// Load .env.local
function loadEnv() {
  const envPath = path.join(process.cwd(), '.env.local');
  if (!fs.existsSync(envPath)) return;
  const content = fs.readFileSync(envPath, 'utf8');
  content.split('\n').forEach((line) => {
    const match = line.match(/^\s*([\w.-]+)\s*=\s*"?(.*?)"?\s*$/);
    if (match && !process.env[match[1]]) {
      process.env[match[1]] = match[2].trim();
    }
  });
}
loadEnv();

const dbUrl = process.env.DATABASE_URL;
if (!dbUrl) {
  console.error('❌ DATABASE_URL not found in .env.local');
  process.exit(1);
}

// Generate connection string variants to try
function getConnectionVariants(url) {
  const variants = [url];
  
  // If using pooler on port 5432, also try port 6543 (transaction mode)
  if (url.includes('pooler.supabase.com:5432')) {
    variants.push(url.replace(':5432', ':6543'));
  }
  
  // Try direct connection (db.PROJECT_REF.supabase.co)
  const projMatch = url.match(/postgres\.([a-z]+)@/);
  if (projMatch) {
    const projRef = projMatch[1];
    const passMatch = url.match(/:([^@]+)@/);
    if (passMatch) {
      variants.push(`postgresql://postgres:${passMatch[1]}@db.${projRef}.supabase.co:5432/postgres`);
    }
  }
  
  return variants;
}

async function tryConnect(url) {
  const pool = new Pool({
    connectionString: url,
    ssl: { rejectUnauthorized: false },
    connectionTimeoutMillis: 8000,
  });
  try {
    const client = await pool.connect();
    console.log(`✅ Connected via: ${url.replace(/:[^@]+@/, ':***@')}`);
    return { client, pool };
  } catch (err) {
    console.log(`❌ Failed: ${url.replace(/:[^@]+@/, ':***@')} → ${err.message}`);
    await pool.end().catch(() => {});
    return null;
  }
}

async function runMigrations() {
  console.log('=== Running Migrations 072 + 073 ===\n');
  
  // Try all connection variants
  const variants = getConnectionVariants(dbUrl);
  let connection = null;
  
  for (const url of variants) {
    connection = await tryConnect(url);
    if (connection) break;
  }
  
  if (!connection) {
    console.error('\n❌ All connection attempts failed.');
    console.error('   The Supabase project may be paused or deleted.');
    console.error('   Please restore it from https://supabase.com/dashboard');
    process.exit(1);
  }
  
  const { client, pool } = connection;
  
  try {
    // Run migration 072
    const m072Path = path.join(__dirname, '..', 'src', 'lib', 'db', 'migrations', '072_fix_login_permissions.sql');
    if (fs.existsSync(m072Path)) {
      console.log('\n--- Running Migration 072: Fix Login Permissions ---');
      const sql072 = fs.readFileSync(m072Path, 'utf8');
      await client.query(sql072);
      console.log('✅ Migration 072 completed');
    }
    
    // Run migration 073
    const m073Path = path.join(__dirname, '..', 'src', 'lib', 'db', 'migrations', '073_fix_deprecated_gemini_models.sql');
    if (fs.existsSync(m073Path)) {
      console.log('\n--- Running Migration 073: Fix Deprecated Gemini Models ---');
      const sql073 = fs.readFileSync(m073Path, 'utf8');
      await client.query(sql073);
      console.log('✅ Migration 073 completed');
    }
    
    // Verify
    console.log('\n--- Verification ---');
    
    // Check function privileges
    const privRes = await client.query(`
      SELECT proname AS function_name,
             has_function_privilege(current_user, p.oid, 'EXECUTE') AS current_user_can_exec
      FROM pg_proc p
      WHERE proname IN ('lookup_user_by_email', 'lookup_user_by_id', 'lookup_session_by_token_hash')
        AND p.pronamespace = 'public'::regnamespace
    `);
    console.log('\nFunction privileges:');
    console.table(privRes.rows);
    
    // Check hotel model configs
    const hotelRes = await client.query(`
      SELECT id, name, model_config::jsonb->>'provider' AS provider, model_config::jsonb->>'model' AS model
      FROM hotels
      ORDER BY created_at DESC
      LIMIT 10
    `);
    console.log('\nHotel model configurations:');
    console.table(hotelRes.rows);
    
    console.log('\n✅ All migrations completed successfully!');
    
  } catch (err) {
    console.error('\n❌ Migration error:', err.message);
    if (err.message.includes('does not exist')) {
      console.error('   Some functions may not exist yet. Run all prior migrations first.');
    }
  } finally {
    client.release();
    await pool.end();
  }
}

runMigrations();
