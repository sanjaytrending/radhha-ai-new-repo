import pg from 'pg';
const { Pool } = pg;

const pool = new Pool({ 
  connectionString: 'postgresql://radha_app:radha_secure_app_pass_2026@localhost:5432/radha_ai'
});

const client = await pool.connect();
try {
  await client.query("BEGIN");
  await client.query("SELECT set_config('app.current_hotel_id', 'cc000000-1111-0000-0000-000000000001', true)");

  // Check user ID for ua164@alpha.com
  const userRes = await client.query(`SELECT id, email, role FROM users WHERE email = 'ua164@alpha.com'`);
  console.log('User:', JSON.stringify(userRes.rows));

  if (userRes.rows.length > 0) {
    const userId = userRes.rows[0].id;
    
    // Check if they exist in staff table
    const staffRes = await client.query(`SELECT * FROM staff WHERE user_id = $1`, [userId]);
    console.log('Staff record:', JSON.stringify(staffRes.rows));
    
    // Check get_staff_hotel_id function result
    const fnRes = await client.query(`SELECT get_staff_hotel_id($1) as hotel_id`, [userId]);
    console.log('get_staff_hotel_id result:', JSON.stringify(fnRes.rows));
  }

  await client.query("COMMIT");
} catch(e) {
  await client.query("ROLLBACK");
  console.error('Error:', e.message);
} finally {
  client.release();
  await pool.end();
}
