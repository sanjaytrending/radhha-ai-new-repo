import { Client } from 'pg';

async function run() {
  const client = new Client({ connectionString: 'postgresql://postgres:password@localhost:5432/postgres' });
  try {
    await client.connect();
    console.log('CONNECTED');
    await client.end();
  } catch (err) {
    console.log('ERROR IS:', err);
  }
}

run();
