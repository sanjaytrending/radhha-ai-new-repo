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
        if (value.startsWith('"') && value.endsWith('"')) value = value.substring(1, value.length - 1);
        if (value.startsWith("'") && value.endsWith("'")) value = value.substring(1, value.length - 1);
        process.env[key] = value;
      }
    });
  }
}

loadEnv();

const originalConnectionString = process.env.DATABASE_URL;
if (!originalConnectionString) {
  console.error('[Migration Error] DATABASE_URL is not set.');
  process.exit(1);
}

let connectionString = originalConnectionString;
if (connectionString.includes('localhost') || connectionString.includes('127.0.0.1')) {
  console.log('Connecting as postgres superuser for local migration...');
  connectionString = 'postgresql://postgres:password@localhost:5432/radha_ai';
}

const pool = new Pool({ connectionString });

async function runMigration() {
  const client = await pool.connect();
  try {
    console.log('[Migration Start] Applying Phase 3 Channel Manager Schema (053)...');
    const sqlPath053 = path.join(process.cwd(), 'src/lib/db/migrations/053_channel_manager.sql');
    if (!fs.existsSync(sqlPath053)) {
      throw new Error(`Migration file not found at: ${sqlPath053}`);
    }
    const sqlContent053 = fs.readFileSync(sqlPath053, 'utf8');

    await client.query('BEGIN');
    await client.query(sqlContent053);
    await client.query('COMMIT');
    console.log('[Migration Completed] Applied 053_channel_manager.sql successfully.');

    console.log('[Migration Start] Applying Webhook Helpers Schema (054)...');
    const sqlPath054 = path.join(process.cwd(), 'src/lib/db/migrations/054_channel_manager_helpers.sql');
    if (!fs.existsSync(sqlPath054)) {
      throw new Error(`Migration file not found at: ${sqlPath054}`);
    }
    const sqlContent054 = fs.readFileSync(sqlPath054, 'utf8');

    await client.query('BEGIN');
    await client.query(sqlContent054);
    
    // Register the scheduled task
    console.log('Registering scheduled task for stuck channel sync jobs...');
    const registerTaskQuery = `
      INSERT INTO scheduled_tasks (task_id, next_run_at)
      VALUES (
        'recover_stuck_channel_sync_jobs', 
        CURRENT_TIMESTAMP
      )
      ON CONFLICT (task_id) DO NOTHING
    `;
    await client.query(registerTaskQuery);
    
    await client.query('COMMIT');
    console.log('[Migration Completed] Applied 054_channel_manager_helpers.sql successfully.');

    console.log('[Migration Start] Applying Webhook Replay Protection Schema (055)...');
    const sqlPath055 = path.join(process.cwd(), 'src/lib/db/migrations/055_webhook_replay_protection.sql');
    if (!fs.existsSync(sqlPath055)) {
      throw new Error(`Migration file not found at: ${sqlPath055}`);
    }
    const sqlContent055 = fs.readFileSync(sqlPath055, 'utf8');

    await client.query('BEGIN');
    await client.query(sqlContent055);
    await client.query('COMMIT');
    console.log('[Migration Completed] Applied 055_webhook_replay_protection.sql successfully.');

  } catch (err: any) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('[Migration Failed] Error executing Channel Manager DDL:', err.message);
    process.exit(1);
  } finally {
    client.release();
    await pool.end();
  }
}

runMigration();
