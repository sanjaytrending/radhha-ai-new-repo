import pg from 'pg';
const { Pool } = pg;

const pool = new Pool({ 
  connectionString: 'postgresql://radha_app:radha_secure_app_pass_2026@localhost:5432/radha_ai'
});

const ROOM_ID = 'cc000000-1111-0000-0000-000000000080';

// Set RLS
const client = await pool.connect();
try {
  await client.query("BEGIN");
  await client.query("SELECT set_config('app.current_hotel_id', 'cc000000-1111-0000-0000-000000000001', true)");
  
  const res = await client.query(
    `SELECT b.id, b.status, b.check_in::text, b.check_out::text, g.name as guest_name FROM bookings b
     LEFT JOIN guests g ON b.guest_id = g.id
     WHERE b.room_id = $1 
     AND b.status != 'cancelled' 
     ORDER BY b.check_in`,
    [ROOM_ID]
  );
  console.log('Active bookings for room:', JSON.stringify(res.rows, null, 2));
  await client.query("COMMIT");
} finally {
  client.release();
  await pool.end();
}
