import pg from 'pg';
const { Pool } = pg;

const pool = new Pool({ 
  connectionString: 'postgresql://radha_app:radha_secure_app_pass_2026@localhost:5432/radha_ai'
});

const HOTEL_ID = 'cc000000-1111-0000-0000-000000000001';
const ROOM_ID = 'cc000000-1111-0000-0000-000000000080';
const PHONE = '+1555987654';

const client = await pool.connect();
try {
  await client.query("BEGIN");
  await client.query("SELECT set_config('app.current_hotel_id', $1, true)", [HOTEL_ID]);
  
  // Cancel all non-seeded bookings (created by tests)
  const cancelRes = await client.query(
    `UPDATE bookings SET status = 'cancelled' 
     WHERE hotel_id = $1 AND room_id = $2 AND status != 'cancelled'
     AND guest_id NOT IN (
       SELECT g.id FROM guests g 
       WHERE g.hotel_id = $1 AND g.name LIKE 'Alpha164%'
     )
     RETURNING id, status, check_in::text, check_out::text`,
    [HOTEL_ID, ROOM_ID]
  );
  console.log('Cancelled bookings:', JSON.stringify(cancelRes.rows, null, 2));
  
  // Also check guests with test phone
  const guestRes = await client.query(
    `SELECT id, name, email, phone FROM guests WHERE hotel_id = $1 AND phone = $2`,
    [HOTEL_ID, PHONE]
  );
  console.log('Guests with test phone:', JSON.stringify(guestRes.rows, null, 2));
  
  await client.query("COMMIT");
} catch(e) {
  await client.query("ROLLBACK");
  console.error(e.message);
} finally {
  client.release();
  await pool.end();
}
