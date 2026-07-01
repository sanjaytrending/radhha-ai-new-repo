import { Client } from 'pg';
import * as dotenv from 'dotenv';
import path from 'path';

// Load .env
dotenv.config({ path: path.resolve(process.cwd(), '.env') });

const ENV_VARS = [
  'DATABASE_URL',
  'NEXTAUTH_SECRET',
  'NEXTAUTH_URL',
  'GROQ_API_KEY',
  'GEMINI_API_KEY',
  'OPENAI_API_KEY',
  'XAI_API_KEY',
  'SUPABASE_URL',
  'SUPABASE_ANON_KEY', 
  'REDIS_URL'
];

async function verifyEnv() {
  console.log('--- PHASE 2: ENVIRONMENT VERIFICATION ---');
  for (const key of ENV_VARS) {
    if (process.env[key]) {
      console.log(`[PASS] ✓ ${key} Loaded`);
    } else {
      console.log(`[FAIL] ✗ ${key} Missing`);
    }
  }
}

async function verifyPostgres() {
  console.log('\n--- PHASE 1: DATABASE VERIFICATION ---');
  const client = new Client({
    connectionString: process.env.DATABASE_URL
  });

  try {
    await client.connect();
    const res = await client.query('SELECT current_database(), current_user, version()');
    console.log('[PASS] ✓ PostgreSQL Connected');
    console.log('  Database:', res.rows[0].current_database);
    console.log('  User:', res.rows[0].current_user);
    
    // Check pgvector
    try {
      const extRes = await client.query('SELECT extversion FROM pg_extension WHERE extname = \'vector\'');
      if (extRes.rowCount !== null && extRes.rowCount > 0) {
        console.log('[PASS] ✓ PGVector Extension Loaded (version ' + extRes.rows[0].extversion + ')');
      } else {
        console.log('[FAIL] ✗ PGVector Extension Not Found');
      }
    } catch (e) {
       console.log('[FAIL] ✗ PGVector Error:', (e as Error).message);
    }
  } catch (err) {
    console.log('[FAIL] ✗ PostgreSQL Connection Failed:', (err as Error).message);
  } finally {
    await client.end();
  }
}

async function main() {
  await verifyEnv();
  await verifyPostgres();
}

main().catch(console.error);
