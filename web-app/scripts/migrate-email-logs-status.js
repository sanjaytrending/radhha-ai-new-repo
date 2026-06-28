const { Pool } = require('pg');
const fs = require('fs');
const path = require('path');

const connectionString = 'postgresql://postgres:password@localhost:5432/radha_ai';
const pool = new Pool({ connectionString });

async function runMigration() {
  const client = await pool.connect();
  try {
    console.log('[Migration Start] Applying Email Logs Status Update Migration (028)...');
    
    const sqlPath = path.join(__dirname, '../src/lib/db/migrations/028_email_logs_status_update.sql');
    if (!fs.existsSync(sqlPath)) {
      throw new Error(`Migration file not found at: ${sqlPath}`);
    }
    const sqlContent = fs.readFileSync(sqlPath, 'utf8');

    await client.query('BEGIN');
    await client.query(sqlContent);
    await client.query('COMMIT');
    console.log('[Migration Completed] Successfully applied email logs status update migration (028).');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('[Migration Failed] Error executing migration:', err.message);
    process.exit(1);
  } finally {
    client.release();
    await pool.end();
  }
}

runMigration();
