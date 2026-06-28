import { Pool } from 'pg';
import * as fs from 'fs';
import * as path from 'path';

function loadEnv() {
  const content = fs.readFileSync(path.join(__dirname, '../.env'), 'utf8');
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
    const rlsRes = await client.query(`
      SELECT c.relname as tablename, c.relrowsecurity, c.relforcerowsecurity
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relkind = 'r'
      ORDER BY c.relname
    `);
    
    console.log('=== TABLES WITH RLS DISABLED OR UNFORCED ===');
    const tables = rlsRes.rows;
    let count = 0;
    tables.forEach(r => {
      if (!r.relrowsecurity || !r.relforcerowsecurity) {
        console.log(`Table: ${r.tablename.padEnd(25)} | RLS Enabled: ${String(r.relrowsecurity).padEnd(5)} | RLS Forced: ${r.relforcerowsecurity}`);
        count++;
      }
    });
    if (count === 0) {
      console.log('None! All tables have RLS enabled and forced.');
    }

  } finally {
    client.release();
    await pool.end();
  }
}

run().catch(e => { console.error(e); pool.end(); });
