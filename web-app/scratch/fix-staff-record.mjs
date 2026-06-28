import pg from 'pg';
const { Pool } = pg;

const pool = new Pool({ 
  connectionString: 'postgresql://radha_app:radha_secure_app_pass_2026@localhost:5432/radha_ai'
});

const HOTEL_ID = 'cc000000-1111-0000-0000-000000000001';
const USER_ID = 'cc000000-1111-0000-0000-000000000010'; // ua164@alpha.com Manager

const client = await pool.connect();
try {
  await client.query("BEGIN");
  await client.query("SELECT set_config('app.current_hotel_id', $1, true)", [HOTEL_ID]);

  // Insert staff record with correct status
  const insertRes = await client.query(`
    INSERT INTO staff (hotel_id, user_id, status, active_conversation_count)
    VALUES ($1, $2, 'online', 0)
    ON CONFLICT (user_id) DO UPDATE SET hotel_id = $1, status = 'online'
    RETURNING *
  `, [HOTEL_ID, USER_ID]);
  console.log('Inserted staff record:', JSON.stringify(insertRes.rows, null, 2));

  // Verify get_staff_hotel_id now works
  const fnRes = await client.query(`SELECT get_staff_hotel_id($1) as hotel_id`, [USER_ID]);
  console.log('get_staff_hotel_id result:', JSON.stringify(fnRes.rows));

  await client.query("COMMIT");
} catch(e) {
  await client.query("ROLLBACK");
  console.error('Error:', e.message);
} finally {
  client.release();
  await pool.end();
}
