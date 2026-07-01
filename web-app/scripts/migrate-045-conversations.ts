import { Pool } from 'pg';
import fs from 'fs';
import path from 'path';

function loadEnv() {
  const envPath = path.join(process.cwd(), '.env');
  if (fs.existsSync(envPath)) {
    const content = fs.readFileSync(envPath, 'utf8');
    content.split('\n').forEach((line) => {
      const match = line.match(/^\s*([\w.-]+)\s*=\s*(.*)?\s*$/);
      if (match) {
        const key = match[1];
        let value = match[2] || '';
        if (value.startsWith('"') && value.endsWith('"')) {
          value = value.substring(1, value.length - 1);
        } else if (value.startsWith("'") && value.endsWith("'")) {
          value = value.substring(1, value.length - 1);
        }
        process.env[key] = value.trim();
      }
    });
  }
}

loadEnv();

const rawConnectionString = process.env.DATABASE_URL;
const connectionString = rawConnectionString?.includes('radha_app:radha_secure_app_pass_2026')
  ? rawConnectionString.replace('radha_app:radha_secure_app_pass_2026', 'postgres:password')
  : 'postgresql://postgres:password@localhost:5432/radha_ai';

if (!connectionString) {
  console.error('[Migration Error] DATABASE_URL is not set.');
  process.exit(1);
}

const pool = new Pool({ connectionString });

async function runMigration() {
  const client = await pool.connect();
  try {
    console.log('[Migration Start] Applying 045_enrich_conversations schema...');

    const sqlPath = path.join(process.cwd(), 'src/lib/db/migrations/045_enrich_conversations.sql');
    if (!fs.existsSync(sqlPath)) {
      throw new Error(`Migration file not found at: ${sqlPath}`);
    }
    const sqlContent = fs.readFileSync(sqlPath, 'utf8');

    await client.query('BEGIN');

    console.log('Executing DDL commands...');
    console.log('--- SQL Start ---');
    console.log(sqlContent);
    console.log('--- SQL End ---');

    const res = await client.query(sqlContent);
    console.log(`Executed successfully. Rows affected: ${res.rowCount}`);

    await client.query('COMMIT');

    // Verify the new columns exist
    console.log('\n[Verification] Checking new columns were added...');
    const verify = await client.query(`
      SELECT column_name, data_type, is_nullable
      FROM information_schema.columns
      WHERE table_name = 'conversations'
        AND column_name IN ('title', 'is_favorite', 'is_archived', 'is_pinned', 'tags', 'conversation_context')
      ORDER BY column_name
    `);

    console.log(`\nFound ${verify.rowCount} new columns:`);
    verify.rows.forEach(row => {
      console.log(`  ✅ ${row.column_name} (${row.data_type}) nullable=${row.is_nullable}`);
    });

    if (verify.rowCount === 6) {
      console.log('\n✅ All 6 columns added successfully! Migration complete.');
    } else {
      console.warn(`\n⚠️ Expected 6 columns, found ${verify.rowCount}.`);
    }

    // Verify new indexes
    console.log('\n[Verification] Checking new indexes exist...');
    const idxVerify = await client.query(`
      SELECT indexname, indexdef
      FROM pg_indexes
      WHERE schemaname = 'public'
        AND tablename = 'conversations'
        AND indexname LIKE 'idx_conversations_hotel_%'
      ORDER BY indexname
    `);

    console.log(`Found ${idxVerify.rowCount} new indexes:`);
    idxVerify.rows.forEach(row => {
      console.log(`  ✅ ${row.indexname}`);
    });

  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('\n[Migration Failed] Error executing DDL:', err);
    process.exit(1);
  } finally {
    client.release();
    await pool.end();
  }
}

runMigration();
