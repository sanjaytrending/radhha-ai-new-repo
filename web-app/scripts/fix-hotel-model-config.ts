/**
 * fix-hotel-model-config.ts
 * Ensures all hotels have a valid model_config pointing to Gemini as primary AI provider.
 * Hotels without model_config or with providers that lack API keys (groq, grok, xai)
 * get updated to use gemini/gemini-2.0-flash which we have a real key for.
 */
import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });
import { Pool } from 'pg';

const pool = new Pool({ connectionString: process.env.DATABASE_URL });

async function run() {
  const client = await pool.connect();
  try {
    console.log('=== Fixing Hotel Model Config ===\n');

    // 1. Show current state
    const current = await client.query(`SELECT id, name, model_config FROM hotels ORDER BY name`);
    console.log('Current hotel model configs:');
    for (const row of current.rows) {
      const mc = row.model_config;
      console.log(`  ${row.name}: provider=${mc?.provider || 'NULL'}, model=${mc?.model || 'NULL'}`);
    }

    // 2. Fix hotels with null model_config or providers without keys
    const problematicProviders = ['groq', 'grok', 'xai', null, undefined, ''];
    const targetConfig = {
      provider: 'gemini',
      model: 'gemini-2.0-flash',
    };

    let fixed = 0;
    for (const row of current.rows) {
      const mc = row.model_config;
      const provider = mc?.provider || null;
      if (!mc || !provider || problematicProviders.includes(provider)) {
        const existingSettings = mc || {};
        const newConfig = { ...existingSettings, ...targetConfig };

        await client.query(
          `UPDATE hotels SET model_config = $1::jsonb, updated_at = CURRENT_TIMESTAMP WHERE id = $2`,
          [JSON.stringify(newConfig), row.id]
        );
        console.log(`  ✅ Fixed: "${row.name}" → gemini/gemini-2.0-flash (was: ${provider || 'NULL'})`);
        fixed++;
      } else {
        console.log(`  ✓  OK: "${row.name}" → ${provider}/${mc.model} (no change needed)`);
      }
    }

    console.log(`\nDone. Fixed ${fixed} hotels.`);

    // 3. Verify
    const after = await client.query(`SELECT id, name, model_config FROM hotels ORDER BY name`);
    console.log('\nUpdated hotel model configs:');
    for (const row of after.rows) {
      const mc = row.model_config;
      console.log(`  ${row.name}: provider=${mc?.provider}, model=${mc?.model}`);
    }
  } finally {
    client.release();
    await pool.end();
  }
}

run().catch(console.error);
