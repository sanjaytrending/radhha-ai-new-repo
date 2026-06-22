import { Client } from 'pg';

async function runExplain() {
  const client = new Client({ connectionString: 'postgresql://postgres:password@localhost:5432/radha_ai' });
  await client.connect();

  try {
    const hotelRes = await client.query('SELECT id FROM hotels LIMIT 1');
    const hotelId = hotelRes.rows[0]?.id;
    const roomRes = await client.query('SELECT id FROM rooms WHERE hotel_id = $1 LIMIT 1', [hotelId]);
    const roomId = roomRes.rows[0]?.id;

    const checkIn = '2026-06-22';
    const checkOut = '2026-06-25';

    console.log(`hotelId: ${hotelId}, roomId: ${roomId}`);
    
    const sql = `EXPLAIN ANALYZE SELECT 
      r.id,
      (
        SELECT booking_reference 
        FROM bookings 
        WHERE hotel_id = $1 
          AND room_id = $2 
          AND status != 'cancelled'
          AND (check_in < $3 AND check_out > $4)
        LIMIT 1
      ) as booking_ref,
      (
        SELECT block_type || ': ' || coalesce(reason, '') 
        FROM room_blocks 
        WHERE hotel_id = $1
          AND room_id = $2
          AND (start_time < CAST($3 || ' 23:59:59' AS TIMESTAMP) AND end_time > CAST($4 || ' 00:00:00' AS TIMESTAMP))
        LIMIT 1
      ) as block_info
    FROM rooms r
    WHERE r.id = $2 AND r.hotel_id = $1`;

    const res = await client.query(sql, [hotelId, roomId, checkOut, checkIn]);
    console.log(res.rows.map(r => r['QUERY PLAN']).join('\n'));
  } catch (err: any) {
    console.error(err);
  } finally {
    await client.end();
  }
}
runExplain();
