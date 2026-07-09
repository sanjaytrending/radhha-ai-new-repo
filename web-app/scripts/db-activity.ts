import { Pool } from 'pg';

const connectionString = 'postgresql://postgres:password@localhost:5432/radha_ai';
const pool = new Pool({ connectionString });

async function checkActivity() {
  const client = await pool.connect();
  try {
    console.log('Checking active queries in PostgreSQL database...');
    const res = await client.query(`
      SELECT pid, usename, query, state, wait_event_type, wait_event, query_start
      FROM pg_stat_activity
      WHERE state IS NOT NULL AND state != 'idle'
      ORDER BY query_start DESC
    `);
    console.log('Active queries:', JSON.stringify(res.rows, null, 2));

    console.log('\nChecking table locks...');
    const locksRes = await client.query(`
      SELECT t.relname AS table_name, l.mode, l.granted, l.pid, a.query
      FROM pg_locks l
      JOIN pg_class t ON l.relation = t.oid
      JOIN pg_stat_activity a ON l.pid = a.pid
      WHERE t.relname NOT LIKE 'pg_%'
    `);
    console.log('Active locks:', JSON.stringify(locksRes.rows, null, 2));

  } finally {
    client.release();
  }
}

checkActivity().then(() => {
  process.exit(0);
}).catch(err => {
  console.error(err);
  process.exit(1);
});
