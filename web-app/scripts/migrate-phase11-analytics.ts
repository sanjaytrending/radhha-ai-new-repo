import { Pool } from 'pg';
import fs from 'fs';
import path from 'path';

// Parse .env manually if running via CLI without Next.js environment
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
        process.env[key] = value;
      }
    });
  }
}

loadEnv();

let connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  console.error('[Migration Error] DATABASE_URL is not set.');
  process.exit(1);
}

if (connectionString.includes('localhost') || connectionString.includes('127.0.0.1')) {
  console.log('Connecting as postgres superuser for local migration...');
  connectionString = 'postgresql://postgres:password@localhost:5432/radha_ai';
}

const pool = new Pool({ connectionString });

async function runMigration() {
  const client = await pool.connect();
  try {
    console.log('[Migration Start] Applying Phase 11 Analytics & PMS Reporting Schema...');
    
    // Read base analytics SQL
    const baseSqlPath = path.join(process.cwd(), 'src/lib/db/migrations/011_analytics.sql');
    if (!fs.existsSync(baseSqlPath)) {
      throw new Error(`Base migration file not found at: ${baseSqlPath}`);
    }
    const baseSqlContent = fs.readFileSync(baseSqlPath, 'utf8');

    // Read advanced analytics additions SQL
    const additionsSqlPath = path.join(process.cwd(), 'src/lib/db/migrations/011_analytics_additions.sql');
    if (!fs.existsSync(additionsSqlPath)) {
      throw new Error(`Additions migration file not found at: ${additionsSqlPath}`);
    }
    const additionsSqlContent = fs.readFileSync(additionsSqlPath, 'utf8');

    await client.query('BEGIN');
    
    // Execute Base migration DDL statements
    console.log('Applying base analytics tables...');
    await client.query(baseSqlContent);

    // Execute Additions migration DDL statements
    console.log('Applying advanced additions columns and staff/reports tables...');
    await client.query(additionsSqlContent);

    await client.query('COMMIT');
    console.log('[Migration Completed] Successfully applied all Phase 11 schemas.');
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('[Migration Failed] Error executing Phase 11 DDL:', err);
    process.exit(1);
  } finally {
    client.release();
    await pool.end();
  }
}

runMigration();
