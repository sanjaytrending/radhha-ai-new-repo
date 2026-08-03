import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });
import { Pool } from 'pg';

const pool = new Pool({ connectionString: process.env.DATABASE_URL });

async function main() {
  const client = await pool.connect();
  try {
    console.log('Creating missing database security definer functions...');

    await client.query(`
      DROP FUNCTION IF EXISTS lookup_user_by_email(TEXT);
      CREATE OR REPLACE FUNCTION lookup_user_by_email(email_input TEXT)
      RETURNS TABLE (
        id UUID,
        email VARCHAR,
        password_hash VARCHAR,
        role VARCHAR,
        hotel_id UUID,
        created_at TIMESTAMP WITH TIME ZONE,
        failed_login_attempts INTEGER,
        locked_until TIMESTAMP WITH TIME ZONE,
        email_verified BOOLEAN,
        last_login_at TIMESTAMP WITH TIME ZONE,
        mfa_secret_encrypted TEXT,
        mfa_enabled BOOLEAN,
        mfa_backup_codes JSONB
      ) SECURITY DEFINER AS $$
      BEGIN
        RETURN QUERY
        SELECT 
          u.id, 
          u.email, 
          u.password_hash, 
          u.role, 
          u.hotel_id, 
          u.created_at,
          COALESCE(u.failed_login_attempts, 0) as failed_login_attempts, 
          u.locked_until, 
          COALESCE(u.email_verified, true) as email_verified,
          u.last_login_at,
          u.mfa_secret_encrypted, 
          COALESCE(u.mfa_enabled, false) as mfa_enabled, 
          u.mfa_backup_codes
        FROM users u
        WHERE LOWER(TRIM(u.email)) = LOWER(TRIM(email_input));
      END;
      $$ LANGUAGE plpgsql;
    `);
    console.log('✅ Created function lookup_user_by_email(TEXT)');

    await client.query(`
      DROP FUNCTION IF EXISTS lookup_user_by_id(UUID);
      CREATE OR REPLACE FUNCTION lookup_user_by_id(id_input UUID)
      RETURNS TABLE (
        id UUID,
        email VARCHAR,
        password_hash VARCHAR,
        role VARCHAR,
        hotel_id UUID,
        created_at TIMESTAMP WITH TIME ZONE,
        failed_login_attempts INTEGER,
        locked_until TIMESTAMP WITH TIME ZONE,
        email_verified BOOLEAN,
        last_login_at TIMESTAMP WITH TIME ZONE,
        mfa_secret_encrypted TEXT,
        mfa_enabled BOOLEAN,
        mfa_backup_codes JSONB
      ) SECURITY DEFINER AS $$
      BEGIN
        RETURN QUERY
        SELECT 
          u.id, 
          u.email, 
          u.password_hash, 
          u.role, 
          u.hotel_id, 
          u.created_at,
          COALESCE(u.failed_login_attempts, 0) as failed_login_attempts, 
          u.locked_until, 
          COALESCE(u.email_verified, true) as email_verified,
          u.last_login_at,
          u.mfa_secret_encrypted, 
          COALESCE(u.mfa_enabled, false) as mfa_enabled, 
          u.mfa_backup_codes
        FROM users u
        WHERE u.id = id_input;
      END;
      $$ LANGUAGE plpgsql;
    `);
    console.log('✅ Created function lookup_user_by_id(UUID)');

    await client.query(`
      DROP FUNCTION IF EXISTS get_conversation_hotel_id(UUID);
      CREATE OR REPLACE FUNCTION get_conversation_hotel_id(conv_id UUID)
      RETURNS UUID SECURITY DEFINER AS $$
      DECLARE
        h_id UUID;
      BEGIN
        SELECT hotel_id INTO h_id FROM conversations WHERE id = conv_id;
        RETURN h_id;
      END;
      $$ LANGUAGE plpgsql;
    `);
    console.log('✅ Created function get_conversation_hotel_id(UUID)');

    // Grant permissions
    await client.query(`
      GRANT EXECUTE ON FUNCTION lookup_user_by_email(TEXT) TO PUBLIC;
      GRANT EXECUTE ON FUNCTION lookup_user_by_id(UUID) TO PUBLIC;
      GRANT EXECUTE ON FUNCTION get_conversation_hotel_id(UUID) TO PUBLIC;
    `);
    console.log('✅ Granted EXECUTE privileges to PUBLIC');

    // Test the function
    const testRes = await client.query('SELECT * FROM lookup_user_by_email($1)', ['testuser_y2j8ka@alpha.com']);
    console.log('\nVerification Test — User Lookup Result:');
    console.log('Row count:', testRes.rowCount);
    if (testRes.rowCount && testRes.rowCount > 0) {
      console.log('User found:', testRes.rows[0].email, 'Role:', testRes.rows[0].role);
    }
  } catch (err) {
    console.error('Error applying functions:', err);
  } finally {
    client.release();
    await pool.end();
  }
}

main();
