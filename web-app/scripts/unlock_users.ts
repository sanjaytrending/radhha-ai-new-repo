import { Client } from 'pg';
import bcrypt from 'bcryptjs';

async function run() {
  const client = new Client({ connectionString: 'postgresql://postgres:password@localhost:5432/radha_ai' });
  await client.connect();
  const hash = await bcrypt.hash('password123', 10);
  const res = await client.query('UPDATE users SET locked_until = NULL, failed_login_attempts = 0, password_hash = $1', [hash]);
  console.log('Unlocked users count:', res.rowCount);
  await client.end();
}

run().catch(console.error);
