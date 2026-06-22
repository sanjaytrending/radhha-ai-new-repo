import { Client } from 'pg';

async function checkConns() {
  const client = new Client({ connectionString: 'postgresql://postgres:password@localhost:5432/postgres' });
  try {
    await client.connect();
    const res = await client.query(`
      SELECT pid, usename, application_name, client_addr, backend_start, state, query 
      FROM pg_stat_activity 
      WHERE datname = 'radha_ai' OR datname = 'postgres'
    `);
    console.table(res.rows.map(r => ({
      pid: r.pid,
      user: r.usename,
      app: r.application_name,
      addr: r.client_addr,
      state: r.state,
      query: r.query.substring(0, 100)
    })));
    await client.end();
  } catch (err: any) {
    console.error('Failed to query connections:', err.message);
  }
}

checkConns();
