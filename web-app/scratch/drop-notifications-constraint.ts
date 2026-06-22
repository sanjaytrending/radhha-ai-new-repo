import { Pool } from 'pg';
import path from 'path';
import fs from 'fs';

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

const connectionString = process.env.DATABASE_URL;
const pool = new Pool({ connectionString });

async function run() {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query("SET LOCAL app.current_hotel_id = ''");
    
    console.log('Dropping notifications_type_check constraint...');
    await client.query(`
      ALTER TABLE notifications DROP CONSTRAINT IF EXISTS notifications_type_check;
    `);
    
    await client.query('COMMIT');
    console.log('Successfully dropped the constraint!');
  } catch (err: any) {
    await client.query('ROLLBACK');
    console.error('Error dropping constraint:', err.message);
  } finally {
    client.release();
    await pool.end();
  }
}

run();
