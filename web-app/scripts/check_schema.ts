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
    // Bookings full schema
    const bk = await client.query(
      `SELECT column_name, column_default, is_nullable
       FROM information_schema.columns
       WHERE table_name='bookings'
       ORDER BY ordinal_position`
    );
    console.log('=== bookings columns ===');
    bk.rows.forEach((r: any) => console.log(`  ${r.column_name}: nullable=${r.is_nullable} default=${r.column_default}`));

    // listen_addresses runtime
    const la = await client.query('SHOW listen_addresses');
    console.log('\n=== listen_addresses (running) ===');
    console.log(' ', la.rows[0]);

    // postgresql.conf value
    const conf = fs.readFileSync('D:/postgsql/data/postgresql.conf', 'utf8');
    const m = conf.match(/^listen_addresses\s*=\s*'([^']+)'/m);
    console.log('\n=== postgresql.conf listen_addresses ===');
    console.log('  File value:', m?.[1] || 'NOT FOUND');

    // RELOAD again
    const rel = await client.query('SELECT pg_reload_conf() as ok');
    console.log('\n=== pg_reload_conf() ===');
    console.log('  Result:', rel.rows[0]);

    // Check again after reload
    const la2 = await client.query('SHOW listen_addresses');
    console.log('\n=== listen_addresses (after reload) ===');
    console.log(' ', la2.rows[0]);

  } finally {
    client.release();
    await pool.end();
  }
}

run().catch(e => { console.error(e.message); pool.end(); });
