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
    const res = await client.query(
      `SELECT column_name, data_type, is_nullable
       FROM information_schema.columns
       WHERE table_name='payments'
       ORDER BY ordinal_position`
    );
    console.log('=== payments columns ===');
    res.rows.forEach((r: any) => console.log(`  ${r.column_name}: type=${r.data_type} nullable=${r.is_nullable}`));
  } finally {
    client.release();
    await pool.end();
  }
}

run().catch(e => { console.error(e.message); pool.end(); });
