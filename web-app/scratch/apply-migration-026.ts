import { Pool } from 'pg';
import * as fs from 'fs';
import * as path from 'path';

async function run() {
  const connectionString = "postgresql://postgres:password@localhost:5432/radha_ai";
  const pool = new Pool({ connectionString });
  const client = await pool.connect();
  try {
    const filePath = path.join(process.cwd(), 'src/lib/db/migrations/026_security_definer_webhooks.sql');
    const sql = fs.readFileSync(filePath, 'utf8');
    console.log('Executing migration 026 using superuser postgres...');
    await client.query(sql);
    console.log('Migration 026 executed successfully.');
  } catch (err: any) {
    console.error('Error executing migration:', err.message);
  } finally {
     client.release();
     await pool.end();
  }
}

run();
