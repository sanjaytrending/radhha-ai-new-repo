import { Client } from 'pg';

async function clear() {
  const client = new Client({ connectionString: 'postgresql://postgres:password@localhost:5432/radha_ai' });
  await client.connect();
  try {
    await client.query("SET LOCAL app.current_hotel_id = ''");
    const res1 = await client.query("DELETE FROM bookings WHERE hotel_id = '9f8e7d6c-5b4a-4f2e-8d0c-9b8a7f6e5d4c'");
    const res2 = await client.query("DELETE FROM guests WHERE hotel_id = '9f8e7d6c-5b4a-4f2e-8d0c-9b8a7f6e5d4c'");
    console.log(`Successfully deleted ${res1.rowCount} bookings and ${res2.rowCount} guests`);
  } catch (err: any) {
    console.error(err.message);
  } finally {
    await client.end();
  }
}
clear();
