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

async function main() {
  const client = await pool.connect();
  try {
    const pass = 'TestP@ss164!';
    const hash = bcrypt.hashSync(pass, 10);

    console.log('Resetting all user passwords to:', pass);
    console.log('Resetting all lockouts and failed login attempts to 0...');

    await client.query(`
      UPDATE users 
      SET password_hash = $1,
          failed_login_attempts = 0,
          locked_until = NULL,
          email_verified = true
    `, [hash]);

    // Verify row count and user listing
    const res = await client.query('SELECT email, role, failed_login_attempts, locked_until FROM users');
    console.log('\n=== UPDATED USERS LIST ===');
    console.table(res.rows);

    console.log('\n✅ All user accounts reset and unlocked successfully!');
  } catch (err: any) {
    console.error('Error resetting users:', err);
  } finally {
    client.release();
    await pool.end();
  }
}

main();
