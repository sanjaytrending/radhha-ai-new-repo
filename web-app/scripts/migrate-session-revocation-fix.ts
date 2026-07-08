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
    console.log('[Migration Start] Applying 049_session_revocation_fix schema...');

    const sqlPath = path.join(process.cwd(), 'src/lib/db/migrations/049_session_revocation_fix.sql');
    if (!fs.existsSync(sqlPath)) {
      throw new Error(`Migration file not found at: ${sqlPath}`);
    }
    const sqlContent = fs.readFileSync(sqlPath, 'utf8');

    await client.query('BEGIN');

    console.log('Executing DDL commands...');
    await client.query(sqlContent);

    await client.query('COMMIT');
    console.log('Migration committed successfully.');

    // Verification
    const verify = await client.query(`
      SELECT column_name, data_type, is_nullable
      FROM information_schema.columns
      WHERE table_name = 'user_sessions'
        AND column_name = 'revoked_at'
    `);

    if (verify.rowCount !== null && verify.rowCount > 0) {
      console.log(`\n✅ Column revoked_at exists: type=${verify.rows[0].data_type}`);
    } else {
      console.error('\n❌ Column revoked_at was not found!');
    }

  } catch (err: any) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('[Migration Failed]:', err.message);
    process.exit(1);
  } finally {
    client.release();
    await pool.end();
  }
}

runMigration();
