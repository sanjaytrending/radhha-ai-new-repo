import { Client } from 'pg';

async function check() {
  const client = new Client({ connectionString: 'postgresql://postgres:password@localhost:5432/radha_ai' });
  try {
    await client.connect();
    const res = await client.query(`
      SELECT tablename, rowsecurity, 
             (SELECT count(*) FROM pg_policies WHERE tablename = t.tablename) as policy_count
      FROM pg_tables t
      WHERE schemaname = 'public'
      ORDER BY tablename
    `);
    console.log('Tables and RLS status:');
    console.table(res.rows);
    await client.end();
  } catch (err: any) {
    console.error('Error:', err.message);
    await client.end();
  }
}

check();
