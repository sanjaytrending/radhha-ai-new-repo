import { Client } from 'pg';

async function testConn(connStr: string) {
  try {
    const client = new Client({ connectionString: connStr });
    await client.connect();
    console.log(`SUCCESS: ${connStr}`);
    await client.end();
    return true;
  } catch (err: any) {
    console.log(`FAILED: ${connStr} - ${err.message}`);
    return false;
  }
}

async function run() {
  const options = [
    'postgresql://postgres:password@localhost:5432/postgres',
    'postgresql://postgres:password@localhost:5432/radha_ai',
    'postgresql://postgres:password@localhost:6432/postgres',
    'postgresql://postgres:password@localhost:6432/radha_ai',
    'postgresql://radha_app:radha_secure_app_pass_2026@localhost:5432/radha_ai',
    'postgresql://radha_app:radha_secure_app_pass_2026@localhost:6432/radha_ai',
  ];

  for (const opt of options) {
    await testConn(opt);
  }
}

run();
