import { Client } from 'pg';

async function test() {
  const client = new Client({ connectionString: 'postgresql://postgres:password@localhost:6433/radha_ai' });
  try {
    await client.connect();
    console.log('Successfully connected to Postgres via PgBouncer!');
    const res = await client.query('SELECT version(), current_user');
    console.log('Result:', res.rows[0]);
    await client.end();
    process.exit(0);
  } catch (err: any) {
    console.error('Failed to connect via PgBouncer:', err.message);
    process.exit(1);
  }
}

test();
