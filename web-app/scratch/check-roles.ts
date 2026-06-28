import { Client } from 'pg';

async function check() {
  const pgClient = new Client({ connectionString: 'postgresql://postgres:password@localhost:5432/radha_ai' });

  try {
    await pgClient.connect();
    
    console.log('Altering functions owner to postgres...');
    await pgClient.query('ALTER FUNCTION get_whatsapp_account_hotel_id(TEXT) OWNER TO postgres');
    await pgClient.query('ALTER FUNCTION get_message_by_uuid(TEXT) OWNER TO postgres');
    console.log('Alter finished.');

    const res = await pgClient.query(`
      SELECT r.rolname as owner, p.proname, p.prosecdef 
      FROM pg_proc p 
      JOIN pg_roles r ON p.proowner = r.oid 
      WHERE p.proname IN ('get_whatsapp_account_hotel_id', 'get_message_by_uuid')
    `);
    console.log('Updated Owners:', res.rows);
  } catch (err: any) {
    console.error('Error:', err.message);
  } finally {
    await pgClient.end().catch(() => {});
  }
}

check();
