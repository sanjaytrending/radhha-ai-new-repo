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
if (!rawConnectionString) {
  console.error('[Migration Error] DATABASE_URL is not set.');
  process.exit(1);
}

const connectionString = rawConnectionString.includes('radha_app:radha_secure_app_pass_2026')
  ? rawConnectionString.replace('radha_app:radha_secure_app_pass_2026', 'postgres:password')
  : 'postgresql://postgres:password@localhost:5432/radha_ai';

const pool = new Pool({ connectionString });

async function runMigration() {
  const client = await pool.connect();
  try {
    console.log('[Migration Start] Applying 040_alter_room_images_image_url_nullable schema...');
    
    const sqlPath = path.join(process.cwd(), 'src/lib/db/migrations/040_alter_room_images_image_url_nullable.sql');
    if (!fs.existsSync(sqlPath)) {
      throw new Error(`Migration file not found at: ${sqlPath}`);
    }
    const sqlContent = fs.readFileSync(sqlPath, 'utf8');

    await client.query('BEGIN');
    
    console.log('Executing DDL commands...');
    const res = await client.query(sqlContent);
    console.log(`Executed. Rows affected: ${res.rowCount}`);

    await client.query('COMMIT');
    console.log('[Migration Completed] Successfully made image_url nullable.');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('[Migration Failed] Error executing DDL:', err);
    process.exit(1);
  } finally {
    client.release();
    await pool.end();
  }
}

runMigration();
