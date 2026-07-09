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
    console.log('[Migration Start] Applying Phase 1 Enterprise Super Admin Portal Migration (052)...');
    
    const sqlPath = path.join(process.cwd(), 'src/lib/db/migrations/052_super_admin_portal.sql');
    if (!fs.existsSync(sqlPath)) {
      throw new Error(`Migration file not found at: ${sqlPath}`);
    }
    const sqlContent = fs.readFileSync(sqlPath, 'utf8');

    await client.query('BEGIN');
    
    console.log('Executing DDL commands...');
    await client.query(sqlContent);

    await client.query('COMMIT');
    console.log('[Migration Completed] Successfully applied Enterprise Super Admin Portal migration (052).');
  } catch (err: any) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('[Migration Failed] Error executing Super Admin Portal DDL:', err.message);
    process.exit(1);
  } finally {
    client.release();
    await pool.end();
  }
}

runMigration();
