import { Pool } from 'pg';
import * as fs from 'fs';
import * as path from 'path';

function loadEnv() {
  const content = fs.readFileSync(path.join(process.cwd(), '.env'), 'utf8');
  content.split('\n').forEach(line => {
    const m = line.match(/^\s*([\w.-]+)\s*=\s*(.*)?\s*$/);
    if (m) {
      let v = m[2] || '';
      if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
      process.env[m[1]] = v;
    }
  });
}
loadEnv();

const pool = new Pool({ connectionString: process.env.DATABASE_URL });

async function run() {
  const client = await pool.connect();
  try {
    const res = await client.query('SELECT hotel_id, phone_number_id, phone_number, is_active FROM whatsapp_accounts');
    console.log('=== whatsapp_accounts ===');
    res.rows.forEach((r: any) => console.log(`  hotel_id=${r.hotel_id} phone_number_id=${r.phone_number_id} phone=${r.phone_number} active=${r.is_active}`));
  } finally {
    client.release();
    await pool.end();
  }
}

run().catch(e => { console.error(e.message); pool.end(); });
