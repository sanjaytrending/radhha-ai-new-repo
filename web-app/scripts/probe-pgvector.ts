import { Client } from 'pg';

async function probePgVector() {
  const connectionString = process.env.DATABASE_URL || 'postgresql://postgres:password@localhost:5432/jjnexus_utf8_test';
  const client = new Client({ connectionString });
  await client.connect();
  try {
    console.log('=== 1. SELECT version() ===');
    const verRes = await client.query('SELECT version();');
    console.log(verRes.rows[0].version);

    console.log('\n=== 2. SELECT extname, extversion FROM pg_extension ===');
    const extRes = await client.query("SELECT extname, extversion FROM pg_extension WHERE extname = 'vector'");
    console.log(JSON.stringify(extRes.rows));

    console.log('\n=== 3. embeddings Table Columns ===');
    const colRes = await client.query(`
      SELECT column_name, data_type, udt_name 
      FROM information_schema.columns 
      WHERE table_name = 'embeddings'
    `);
    console.log(JSON.stringify(colRes.rows));

    console.log('\n=== 4. idx_embeddings_vector Definition ===');
    const idxRes = await client.query(`
      SELECT indexname, indexdef 
      FROM pg_indexes 
      WHERE indexname = 'idx_embeddings_vector'
    `);
    console.log(JSON.stringify(idxRes.rows));
  } finally {
    await client.end();
  }
}

probePgVector().catch((err) => {
  console.error('[Probe Error]:', err);
  process.exit(1);
});
