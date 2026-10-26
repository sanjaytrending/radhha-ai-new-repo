import { Client } from 'pg';

async function recreateUtf8Db(port?: number) {
  const adminConnStr = process.env.ADMIN_DATABASE_URL || 'postgresql://postgres:password@localhost:5432/postgres';
  const client = new Client({ connectionString: adminConnStr });
  await client.connect();
  try {
    await client.query('DROP DATABASE IF EXISTS jjnexus_utf8_test');
    await client.query("CREATE DATABASE jjnexus_utf8_test WITH ENCODING 'UTF8' TEMPLATE template0");
    console.log(`[DB Recreated] Database jjnexus_utf8_test created with UTF8 template0 on ${adminConnStr}`);
  } finally {
    await client.end();
  }
}

const targetPort = process.env.DB_PORT ? parseInt(process.env.DB_PORT) : 5432;
recreateUtf8Db(targetPort).catch((err) => {
  console.error('[Recreate DB Error]:', err);
  process.exit(1);
});
