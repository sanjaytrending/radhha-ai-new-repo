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
        process.env[key] = value;
      }
    });
  }
}

loadEnv();

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  console.error('[Migration Error] DATABASE_URL is not set.');
  process.exit(1);
}

const pool = new Pool({ connectionString });

async function runMigration() {
  const client = await pool.connect();
  try {
    console.log('[Migration Start] Applying Phase 16.2A Missing Indexes...');
    
    const sqlPath = path.join(process.cwd(), 'src/lib/db/migrations/022_missing_indexes.sql');
    if (!fs.existsSync(sqlPath)) {
      throw new Error(`Migration file not found at: ${sqlPath}`);
    }
    const sqlContent = fs.readFileSync(sqlPath, 'utf8');

    await client.query('BEGIN');
    
    console.log('Executing DDL commands...');
    await client.query(sqlContent);

    await client.query('COMMIT');
    console.log('[Migration Completed] Successfully applied all Phase 16.2A indexes.');
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('[Migration Failed] Error executing Phase 16.2A DDL:', err);
    process.exit(1);
  } finally {
    client.release();
    await pool.end();
  }
}

runMigration();
