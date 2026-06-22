import { Pool } from 'pg';
import * as fs from 'fs';
import * as path from 'path';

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
        process.env[key] = value;
      }
    });
  }
}
loadEnv();

const pool = new Pool({ connectionString: process.env.DATABASE_URL });

async function investigate() {
  const client = await pool.connect();
  try {
    // 1. RLS status on all tables
    const rlsRes = await client.query(`
      SELECT tablename, rowsecurity
      FROM pg_tables WHERE schemaname='public'
      ORDER BY tablename
    `);
    console.log('\n=== RLS STATUS (all tables) ===');
    rlsRes.rows.forEach((r: any) => console.log(`  ${r.tablename}: RLS=${r.rowsecurity}`));

    // 2. Policies
    const polRes = await client.query(`
      SELECT tablename, policyname, cmd, qual
      FROM pg_policies WHERE schemaname='public'
      ORDER BY tablename
    `);
    console.log('\n=== POLICIES ===');
    polRes.rows.forEach((r: any) => console.log(`  ${r.tablename} -> ${r.policyname} (${r.cmd})`));

    // 3. Users table columns
    const usersColRes = await client.query(`
      SELECT column_name, data_type FROM information_schema.columns
      WHERE table_name='users' ORDER BY ordinal_position
    `);
    console.log('\n=== USERS TABLE COLUMNS ===');
    console.log(usersColRes.rows.map((r: any) => r.column_name).join(', '));

    // 4. rate_limits table columns
    const rlColRes = await client.query(`
      SELECT column_name, data_type FROM information_schema.columns
      WHERE table_name='rate_limits' ORDER BY ordinal_position
    `);
    console.log('\n=== rate_limits TABLE COLUMNS ===');
    console.log(rlColRes.rows.map((r: any) => r.column_name).join(', '));

    // 5. security_events check constraint
    const chkRes = await client.query(`
      SELECT conname, pg_get_constraintdef(c.oid) as def
      FROM pg_constraint c
      JOIN pg_namespace n ON n.oid=c.connamespace
      WHERE n.nspname='public' AND c.conname LIKE '%event_type%'
    `);
    console.log('\n=== security_events event_type constraint ===');
    chkRes.rows.forEach((r: any) => console.log(`  ${r.conname}: ${r.def}`));

    // 6. Test conversations RLS context
    await client.query('BEGIN');
    await client.query(`SELECT set_config('app.current_hotel_id', 'aa000000-0000-0000-0000-000000000001', true)`);
    const convRes = await client.query(`SELECT id, hotel_id FROM conversations`);
    await client.query('COMMIT');
    console.log('\n=== conversations visible in Hotel A context ===');
    convRes.rows.forEach((r: any) => console.log(`  id=${r.id} hotel_id=${r.hotel_id}`));

    // 7. Bookings RLS check - attempt insert with no room reference bypass
    console.log('\n=== bookings table columns ===');
    const bkColRes = await client.query(`SELECT column_name FROM information_schema.columns WHERE table_name='bookings' ORDER BY ordinal_position`);
    console.log(bkColRes.rows.map((r: any) => r.column_name).join(', '));

    // 8. tool-executor.ts key patterns
    console.log('\n=== tool-executor.ts key patterns ===');
    const toolSrc = fs.readFileSync(path.join(process.cwd(), 'src/lib/ai/tool-executor.ts'), 'utf8');
    const patterns = ['hotel_id', 'session', 'FOR UPDATE SKIP LOCKED', 'security_events', 'validate', 'typeof', 'hotel'];
    patterns.forEach(p => {
      const found = toolSrc.includes(p);
      console.log(`  "${p}": ${found ? 'FOUND' : 'NOT FOUND'}`);
    });

    // Show first 50 lines of tool-executor.ts
    const lines = toolSrc.split('\n').slice(0, 60).join('\n');
    console.log('\n=== tool-executor.ts first 60 lines ===');
    console.log(lines);

  } finally {
    client.release();
    await pool.end();
  }
}

investigate().catch(e => { console.error('ERROR:', e.message); pool.end(); });
