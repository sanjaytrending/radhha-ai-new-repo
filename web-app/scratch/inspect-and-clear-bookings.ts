import { Client } from 'pg';

async function run() {
  const client = new Client({ connectionString: 'postgresql://postgres:password@localhost:5432/radha_ai' });
  await client.connect();
  try {
    const hotelId = 'cc000000-1111-0000-0000-000000000001';
    console.log('Querying bookings for Hotel A...');
    const res = await client.query('SELECT id, room_id, check_in, check_out, status, booking_reference FROM bookings WHERE hotel_id = $1', [hotelId]);
    console.log(`Found ${res.rowCount} bookings:`);
    for (const row of res.rows) {
      console.log(`- Ref: ${row.booking_reference}, Room: ${row.room_id}, Dates: ${row.check_in.toISOString().split('T')[0]} to ${row.check_out.toISOString().split('T')[0]}, Status: ${row.status}`);
    }

    console.log('Deleting bookings with status confirmed or pending...');
    const delRes = await client.query("DELETE FROM bookings WHERE hotel_id = $1 AND status != 'cancelled'", [hotelId]);
    console.log(`Successfully deleted ${delRes.rowCount} bookings`);
  } catch (err: any) {
    console.error(err.message);
  } finally {
    await client.end();
  }
}
run();
