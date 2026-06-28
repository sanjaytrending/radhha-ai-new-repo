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
    // 1. Get all tables in the DB
    const tablesRes = await client.query(
      `SELECT table_name FROM information_schema.tables 
       WHERE table_schema='public' AND table_type='BASE TABLE'
       ORDER BY table_name`
    );
    console.log('=== TABLES ===');
    for (const row of tablesRes.rows) {
      console.log(`Table: ${row.table_name}`);
      const columnsRes = await client.query(
        `SELECT column_name, data_type, is_nullable
         FROM information_schema.columns
         WHERE table_name=$1
         ORDER BY ordinal_position`,
        [row.table_name]
      );
      columnsRes.rows.forEach((c: any) => {
        console.log(`  - ${c.column_name} (${c.data_type}, nullable=${c.is_nullable})`);
      });
    }
  } finally {
    client.release();
    await pool.end();
  }
}

run().catch(e => { console.error(e); pool.end(); });
