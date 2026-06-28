const { Client } = require('pg');
async function run() {
  const client = new Client({ connectionString: process.env.DATABASE_URL || 'postgresql://radha_app:radha_secure_app_pass_2026@localhost:5432/radha_ai?schema=public' });
  await client.connect();
  const res = await client.query("SELECT * FROM room_types LIMIT 1");
  console.log('RoomType Row:', res.rows[0] ? Object.keys(res.rows[0]) : 'No rows');
  
  // Also check if there's any other table starting with room
  const tables = await client.query("SELECT table_name FROM information_schema.tables WHERE table_schema='public' AND table_name LIKE 'room%'");
  console.log('Tables matching room%:', tables.rows.map(r => r.table_name));

  await client.end();
}
run().catch(console.error);
