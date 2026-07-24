import { Client } from 'pg';
import fs from 'fs';

async function run() {
  const client = new Client({ connectionString: 'postgresql://radha_app:radha_secure_app_pass_2026@localhost:5432/radha_ai?schema=public' });
  await client.connect();
  const sql = fs.readFileSync('src/lib/db/migrations/070_backfill_rooms.sql', 'utf8');
  try {
    await client.query(sql);
    console.log("Success!");
  } catch (e) {
    console.error("Failed!", e);
  } finally {
    await client.end();
  }
}
run();
