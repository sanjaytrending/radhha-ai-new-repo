import { Client } from 'pg';

async function queryCurrencies() {
  const connStr = process.env.DATABASE_URL || 'postgresql://postgres:password@localhost:5432/jjnexus_utf8_test';
  const client = new Client({ connectionString: connStr });
  await client.connect();
  try {
    const res = await client.query("SELECT code, symbol FROM currencies WHERE code IN ('INR','EUR') ORDER BY code");
    console.log('[Currencies Query Result]:');
    console.log(JSON.stringify(res.rows, null, 2));
  } finally {
    await client.end();
  }
}

queryCurrencies().catch((err) => {
  console.error('[Query Currencies Error]:', err);
  process.exit(1);
});
