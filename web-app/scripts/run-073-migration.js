/**
 * Run migration 073 — Update all hotels from deprecated Gemini models to gemini-3.6-flash
 * Against: Production Supabase
 */
const { Pool } = require('pg');

const DB_URL = process.env.DATABASE_URL || 
  'postgresql://postgres.pfjujlzfwswujyjnvlup:RadhaHotelDbPass2026@aws-0-ap-northeast-1.pooler.supabase.com:5432/postgres';

const pool = new Pool({
  connectionString: DB_URL,
  ssl: { rejectUnauthorized: false },
  connectionTimeoutMillis: 10000,
  statement_timeout: 15000,
});

async function run() {
  const client = await pool.connect();
  try {
    // Step 1: BEFORE state
    console.log('=== BEFORE MIGRATION ===');
    const before = await client.query(
      `SELECT id, name, model_config->>'provider' AS provider, model_config->>'model' AS model FROM hotels ORDER BY name`
    );
    for (const row of before.rows) {
      console.log(`  Hotel: ${row.name} | provider: ${row.provider} | model: ${row.model}`);
    }

    // Step 2: Run migration
    const updateResult = await client.query(`
      UPDATE hotels
      SET model_config = jsonb_set(
        COALESCE(model_config, '{}'::jsonb),
        '{model}',
        '"gemini-3.6-flash"'
      )
      WHERE model_config IS NOT NULL
        AND model_config->>'provider' = 'gemini'
        AND (model_config->>'model' = 'gemini-2.0-flash' OR model_config->>'model' = 'gemini-2.5-flash')
    `);
    console.log('\n=== MIGRATION RESULT ===');
    console.log(`  Rows updated: ${updateResult.rowCount}`);

    // Step 3: AFTER state
    console.log('\n=== AFTER MIGRATION ===');
    const after = await client.query(
      `SELECT id, name, model_config->>'provider' AS provider, model_config->>'model' AS model FROM hotels ORDER BY name`
    );
    for (const row of after.rows) {
      const status = (row.provider === 'gemini' && row.model === 'gemini-3.6-flash') ? '✅' :
                     (row.provider === 'gemini' && row.model !== 'gemini-3.6-flash') ? '❌ STILL OLD' : '⬜ non-gemini';
      console.log(`  ${status} ${row.name} | provider: ${row.provider} | model: ${row.model} | id: ${row.id}`);
    }

    // Step 4: Verify no stragglers
    const stale = await client.query(
      `SELECT COUNT(*) as count FROM hotels WHERE model_config->>'model' IN ('gemini-2.0-flash', 'gemini-2.5-flash')`
    );
    console.log('\n=== VERIFICATION ===');
    console.log(`  Hotels still on deprecated Gemini model: ${stale.rows[0].count}`);
    if (parseInt(stale.rows[0].count) === 0) {
      console.log('  ✅ ALL HOTELS MIGRATED SUCCESSFULLY');
    } else {
      console.log('  ❌ SOME HOTELS STILL ON DEPRECATED MODEL');
    }
  } finally {
    client.release();
    await pool.end();
  }
}

run().catch(err => { console.error('FATAL:', err.message); process.exit(1); });
