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

async function deepInvestigate() {
  const client = await pool.connect();
  try {
    // 1. Actual policy QUAL for conversations
    const polRes = await client.query(`
      SELECT tablename, policyname, cmd, qual, with_check
      FROM pg_policies
      WHERE schemaname='public' AND tablename='conversations'
    `);
    console.log('\n=== CONVERSATIONS POLICY DEFINITIONS ===');
    polRes.rows.forEach((r: any) => {
      console.log(`  Policy: ${r.policyname}`);
      console.log(`  QUAL: ${r.qual}`);
      console.log(`  WITH_CHECK: ${r.with_check}`);
    });

    // 2. Test the RLS context properly with superuser bypass
    // Superuser (postgres) bypasses RLS - this explains the leak!
    await client.query('BEGIN');
    await client.query(`SELECT set_config('app.current_hotel_id', 'aa000000-0000-0000-0000-000000000001', true)`);
    const convRes1 = await client.query('SELECT id, hotel_id FROM conversations');
    await client.query('COMMIT');
    console.log(`\n=== conversations as superuser (postgres) with Hotel A context ===`);
    console.log(`  Row count: ${convRes1.rows.length}`);
    convRes1.rows.forEach((r: any) => console.log(`  id=${r.id} hotel_id=${r.hotel_id}`));
    console.log(`  NOTE: postgres user is superuser and BYPASSES RLS by default!`);

    // 3. Check if current user is superuser
    const suRes = await client.query(`SELECT current_user, usesuper FROM pg_user WHERE usename=current_user`);
    console.log('\n=== Current user superuser status ===');
    suRes.rows.forEach((r: any) => console.log(`  user=${r.current_user} superuser=${r.usesuper}`));

    // 4. Check if radha_app role exists
    const roleRes = await client.query(`SELECT rolname, rolsuper, rolbypassrls FROM pg_roles WHERE rolname='radha_app'`);
    console.log('\n=== radha_app role exists ===');
    console.log(roleRes.rows.length > 0 ? JSON.stringify(roleRes.rows[0]) : 'NOT FOUND');

    // 5. security_events valid event types
    const chkRes = await client.query(`
      SELECT pg_get_constraintdef(c.oid) as def
      FROM pg_constraint c JOIN pg_namespace n ON n.oid=c.connamespace
      WHERE n.nspname='public' AND c.conname='security_events_event_type_check'
    `);
    console.log('\n=== security_events valid event_types ===');
    console.log(chkRes.rows[0]?.def);

    // 6. bookings table - check if guest_name column exists
    const bkRes = await client.query(`SELECT column_name FROM information_schema.columns WHERE table_name='bookings' ORDER BY ordinal_position`);
    console.log('\n=== bookings columns ===');
    console.log(bkRes.rows.map((r: any) => r.column_name).join(', '));

    // 7. Test with a non-superuser session — simulate what app user would see
    // Try setting role to radha_app if it exists
    try {
      await client.query(`SET ROLE radha_app`);
      await client.query('BEGIN');
      await client.query(`SELECT set_config('app.current_hotel_id', 'aa000000-0000-0000-0000-000000000001', true)`);
      const r = await client.query('SELECT id, hotel_id FROM conversations');
      await client.query('COMMIT');
      console.log(`\n=== conversations as radha_app role with Hotel A context ===`);
      console.log(`  Row count: ${r.rows.length}`);
      r.rows.forEach((row: any) => console.log(`  id=${row.id} hotel_id=${row.hotel_id}`));
      await client.query('RESET ROLE');
    } catch (e: any) {
      console.log(`\n=== radha_app role test failed: ${e.message} ===`);
    }

    // 8. pg_hba.conf location
    const pgConfRes = await client.query(`SHOW hba_file`);
    console.log('\n=== pg_hba.conf location ===');
    console.log(pgConfRes.rows[0]);

  } finally {
    client.release();
    await pool.end();
  }
}

deepInvestigate().catch(e => { console.error('ERR:', e.message); pool.end(); });
