import { Pool } from 'pg';
import * as path from 'path';
import * as fs from 'fs';

function loadEnv() {
  const envPath = path.join(process.cwd(), '.env');
  if (fs.existsSync(envPath)) {
    fs.readFileSync(envPath, 'utf8').split('\n').forEach((line) => {
      const match = line.match(/^\s*([\w.-]+)\s*=\s*(.*)?$/);
      if (match) {
        let v = match[2]?.trim() || '';
        if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
        process.env[match[1]] = v;
      }
    });
  }
}
loadEnv();

const connectionString = process.env.DATABASE_URL
  ? process.env.DATABASE_URL.replace('radha_app:radha_secure_app_pass_2026', 'postgres:password')
  : 'postgresql://postgres:password@localhost:5432/radha_ai';

const pool = new Pool({ connectionString });

async function run() {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    
    console.log('Redefining users RLS policy...');
    await client.query('DROP POLICY IF EXISTS hotel_isolation_policy ON users');
    await client.query(`
      CREATE POLICY hotel_isolation_policy ON users
          FOR ALL
          USING (
            (hotel_id IS NULL AND NULLIF(current_setting('app.current_hotel_id', true), '') IS NULL)
            OR
            (hotel_id = NULLIF(current_setting('app.current_hotel_id', true), '')::UUID)
            OR
            (NULLIF(current_setting('app.current_hotel_id', true), '') IS NULL)
          )
    `);

    console.log('Redefining user_sessions RLS policy...');
    await client.query('DROP POLICY IF EXISTS user_sessions_isolation ON user_sessions');
    await client.query(`
      CREATE POLICY user_sessions_isolation ON user_sessions
          FOR ALL
          USING (
            (hotel_id IS NULL AND NULLIF(current_setting('app.current_hotel_id', true), '') IS NULL)
            OR
            (hotel_id = NULLIF(current_setting('app.current_hotel_id', true), '')::UUID)
            OR
            (NULLIF(current_setting('app.current_hotel_id', true), '') IS NULL)
          )
    `);

    await client.query('COMMIT');
    console.log('Successfully redefined RLS policies for users and user_sessions.');
  } catch (e) {
    await client.query('ROLLBACK');
    console.error('Failed to redefine RLS policies:', e);
  } finally {
    client.release();
    await pool.end();
  }
}

run();
