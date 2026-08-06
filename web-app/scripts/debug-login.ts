import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });
import { Pool } from 'pg';
import bcrypt from 'bcryptjs';
import fs from 'fs';
import path from 'path';

function loadEnv() {
  const envPath = path.join(process.cwd(), '.env.local');
  if (fs.existsSync(envPath)) {
    const content = fs.readFileSync(envPath, 'utf8');
    content.split('\n').forEach((line) => {
      const match = line.match(/^\s*([\w.-]+)\s*=\s*(.*)?\s*$/);
      if (match) {
        const key = match[1];
        let value = match[2] || '';
        if (value.startsWith('"') && value.endsWith('"')) {
          value = value.substring(1, value.length - 1);
        } else if (value.startsWith("'") && value.endsWith("'")) {
          value = value.substring(1, value.length - 1);
        }
        process.env[key] = value.trim();
      }
    });
  }
}

loadEnv();

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false }
});

async function debugAuth(email: string, pass: string) {
  const client = await pool.connect();
  try {
    console.log(`\n=== Testing login for [${email}] with pass [${pass}] ===`);
    
    // 1. Direct table query
    const rawRes = await client.query('SELECT id, email, password_hash, role, failed_login_attempts, locked_until FROM users WHERE LOWER(TRIM(email)) = LOWER(TRIM($1))', [email]);
    console.log('Direct SQL rowCount:', rawRes.rowCount);
    if (rawRes.rowCount && rawRes.rowCount > 0) {
      const u = rawRes.rows[0];
      console.log('User found directly:', { id: u.id, email: u.email, role: u.role, attempts: u.failed_login_attempts, locked: u.locked_until });
      const match = bcrypt.compareSync(pass, u.password_hash);
      console.log('Bcrypt comparison result (direct):', match ? '✅ MATCH' : '❌ MISMATCH');
    }

    // 2. RPC function query
    const rpcRes = await client.query('SELECT * FROM lookup_user_by_email($1) LIMIT 1', [email]);
    console.log('RPC SQL rowCount:', rpcRes.rowCount);
    if (rpcRes.rowCount && rpcRes.rowCount > 0) {
      const u = rpcRes.rows[0];
      console.log('User found via RPC:', { id: u.id, email: u.email, role: u.role });
      const match = bcrypt.compareSync(pass, u.password_hash);
      console.log('Bcrypt comparison result (RPC):', match ? '✅ MATCH' : '❌ MISMATCH');
    }
  } catch (err: any) {
    console.error('Error during debugAuth:', err);
  } finally {
    client.release();
  }
}

async function main() {
  await debugAuth('admin@hotel.com', 'TestP@ss164!');
  await debugAuth('admin@radha.ai', 'TestP@ss164!');
  await pool.end();
}

main();
