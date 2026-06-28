import pg from 'pg';
const { Pool } = pg;

const pool = new Pool({ 
  connectionString: 'postgresql://radha_app:radha_secure_app_pass_2026@localhost:5432/radha_ai'
});

const HOTEL_ID = 'cc000000-1111-0000-0000-000000000001';
const USER_ID = 'cc000000-1111-0000-0000-000000000010'; // ua164@alpha.com Manager

const client = await pool.connect();
try {
  // Find valid status values for staff
  const constraintRes = await client.query(`
    SELECT pg_get_constraintdef(c.oid) as constraint_def
    FROM pg_constraint c
    JOIN pg_class t ON c.conrelid = t.oid
    WHERE t.relname = 'staff' AND c.contype = 'c'
  `);
  console.log('Staff constraints:', JSON.stringify(constraintRes.rows, null, 2));

  // Also check existing staff records for valid status values
  const staffRes = await client.query(`SELECT DISTINCT status FROM staff LIMIT 5`);
  console.log('Existing staff statuses:', JSON.stringify(staffRes.rows));

} catch(e) {
  console.error('Error:', e.message);
} finally {
  client.release();
  await pool.end();
}
