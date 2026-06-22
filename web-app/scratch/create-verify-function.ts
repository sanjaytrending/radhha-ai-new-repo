import { Pool } from 'pg';
import path from 'path';
import fs from 'fs';

function loadEnv() {
  const envPath = path.join(process.cwd(), '.env');
  if (fs.existsSync(envPath)) {
    const content = fs.readFileSync(envPath, 'utf8');
    content.split('\n').forEach((line) => {
      const match = line.match(/^\s*([\w.-]+)\s*=\s*(.*)?\s*$/);
      if (match) {
        const key = match[1];
        let value = match[2] || '';
        if (value.startsWith('"') && value.endsWith('"')) value = value.substring(1, value.length - 1);
        if (value.startsWith("'") && value.endsWith("'")) value = value.substring(1, value.length - 1);
        process.env[key] = value;
      }
    });
  }
}

loadEnv();

const connectionString = process.env.DATABASE_URL;
const pool = new Pool({ connectionString });

async function run() {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query("SET LOCAL app.current_hotel_id = ''");
    
    console.log('Creating verify_user_session SECURITY DEFINER function...');
    await client.query(`
      CREATE OR REPLACE FUNCTION verify_user_session(p_session_token_hash TEXT)
      RETURNS TABLE(hotel_id UUID, revoked BOOLEAN, expires_at TIMESTAMPTZ, last_active_at TIMESTAMPTZ)
      LANGUAGE plpgsql
      SECURITY DEFINER
      SET search_path = public
      AS $$
      BEGIN
        RETURN QUERY
        SELECT s.hotel_id, s.revoked, s.expires_at, s.last_active_at
        FROM user_sessions s
        WHERE s.session_token_hash = p_session_token_hash
        LIMIT 1;
      END;
      $$;
    `);
    
    console.log('Granting EXECUTE on verify_user_session to radha_app...');
    await client.query(`
      GRANT EXECUTE ON FUNCTION verify_user_session(TEXT) TO radha_app;
    `);
    
    await client.query('COMMIT');
    console.log('Function created and permissions granted successfully!');
  } catch (err: any) {
    await client.query('ROLLBACK');
    console.error('Error creating function:', err.message);
  } finally {
    client.release();
    await pool.end();
  }
}

run();
