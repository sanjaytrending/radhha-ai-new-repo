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
    
    console.log('=== ALL TABLES RLS STATUS ===');
    const tables = rlsRes.rows;
    tables.forEach(r => {
      console.log(`Table: ${r.tablename.padEnd(25)} | RLS Enabled: ${String(r.relrowsecurity).padEnd(5)} | RLS Forced: ${r.relforcerowsecurity}`);
    });

    const policiesRes = await client.query(`
      SELECT tablename, policyname, cmd, qual
      FROM pg_policies
      WHERE schemaname = 'public'
      ORDER BY tablename, policyname
    `);
    
    console.log('\n=== ALL RLS POLICIES ===');
    policiesRes.rows.forEach(p => {
      console.log(`Table: ${p.tablename.padEnd(25)} | Policy: ${p.policyname.padEnd(30)} | Cmd: ${p.cmd.padEnd(6)} | Qual: ${p.qual}`);
    });

  } finally {
    client.release();
    await pool.end();
  }
}

run().catch(e => { console.error(e); pool.end(); });
