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
    // Check if background_jobs has RLS enabled
    const rlsRes = await client.query(`
      SELECT c.relname, c.relrowsecurity, c.relforcerowsecurity
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relname IN ('background_jobs', 'user_sessions', 'users', 'security_events')
    `);
    console.log('=== RLS Status ===');
    rlsRes.rows.forEach(r => {
      console.log(`Table: ${r.relname} | relrowsecurity: ${r.relrowsecurity} | relforcerowsecurity: ${r.relforcerowsecurity}`);
    });

    // Check policies on these tables
    const policiesRes = await client.query(`
      SELECT tablename, policyname, roles, cmd, qual, with_check
      FROM pg_policies
      WHERE schemaname = 'public' AND tablename IN ('background_jobs', 'user_sessions', 'users', 'security_events')
    `);
    console.log('\n=== RLS Policies ===');
    policiesRes.rows.forEach(p => {
      console.log(`Table: ${p.tablename} | Policy: ${p.policyname} | Cmd: ${p.cmd} | Qual: ${p.qual}`);
    });

    // Check constraints on user_sessions
    const constraintsRes = await client.query(`
      SELECT column_name, is_nullable, data_type
      FROM information_schema.columns
      WHERE table_name = 'user_sessions' AND column_name = 'hotel_id'
    `);
    console.log('\n=== user_sessions.hotel_id column ===');
    constraintsRes.rows.forEach(c => {
      console.log(`Column: ${c.column_name} | is_nullable: ${c.is_nullable} | type: ${c.data_type}`);
    });

  } finally {
    client.release();
    await pool.end();
  }
}

run().catch(e => { console.error(e); pool.end(); });
