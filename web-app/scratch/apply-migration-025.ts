import { Pool } from 'pg';
import * as fs from 'fs';
import * as path from 'path';

function loadEnv() {
  const envPath = path.join(process.cwd(), '.env');
  if (fs.existsSync(envPath)) {
    fs.readFileSync(envPath, 'utf8').split('\n').forEach((line) => {
      const match = line.match(/^\s*([\w.-]+)\s*=\s*(.*)?$/);
      if (match) {
        let v = match[2]?.trim() || '';
        if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1,-1);
        process.env[match[1]] = v;
      }
    });
  }
}

async function run() {
  loadEnv();
  const connectionString = "postgresql://postgres:password@localhost:5432/radha_ai";
  const pool = new Pool({ connectionString });
  const client = await pool.connect();
  try {
    const filePath = path.join(process.cwd(), 'src/lib/db/migrations/025_security_definer_lookups.sql');
    const sql = fs.readFileSync(filePath, 'utf8');
    console.log('Executing migration 025...');
    await client.query(sql);
    console.log('Migration 025 executed successfully.');
  } catch (err: any) {
    console.error('Error executing migration:', err.message);
  } finally {
     client.release();
     await pool.end();
  }
}

run();
