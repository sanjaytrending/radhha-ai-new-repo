const { Pool } = require('pg');
const fs = require('fs');
const path = require('path');

function loadEnv() {
  const envPath = path.join(__dirname, '../.env');
  if (fs.existsSync(envPath)) {
    const content = fs.readFileSync(envPath, 'utf8');
    content.split('\n').forEach((line) => {
      const match = line.match(/^\s*([\w.-]+)\s*=\s*(.*)?\s*$/);
      if (match) {
        const key = match[1];
        let value = match[2] || '';
        if (value.startsWith('"') && value.endsWith('"')) value = value.substring(1, value.length - 1);
        if (value.startsWith("'") && value.endsWith("'")) value = value.substring(1, value.length - 1);
        process.env[key] = value.trim();
      }
    });
  }
}

loadEnv();

const connectionString = process.env.DATABASE_URL 
  ? process.env.DATABASE_URL.replace('radha_app:radha_secure_app_pass_2026', 'postgres:password') 
  : 'postgresql://postgres:password@localhost:5432/radha_ai';

const pool = new Pool({ connectionString });

async function runMigration() {
  const client = await pool.connect();
  try {
    console.log('[Migration Start] Applying Phase 19 room images database migration (034)...');
    
    const sqlPath = path.join(__dirname, '../src/lib/db/migrations/034_update_room_images_table.sql');
    if (!fs.existsSync(sqlPath)) {
      throw new Error(`Migration file not found at: ${sqlPath}`);
    }
    const sqlContent = fs.readFileSync(sqlPath, 'utf8');

    await client.query('BEGIN');
    await client.query(sqlContent);
    await client.query('COMMIT');
    console.log('[Migration Completed] Successfully applied Phase 19 database migration (034).');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('[Migration Failed] Error executing Phase 19 DDL:', err.message);
    process.exit(1);
  } finally {
    client.release();
    await pool.end();
  }
}

runMigration();
