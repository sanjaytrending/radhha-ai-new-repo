import { Pool } from 'pg';

const connectionString = 'postgresql://radha_app:radha_secure_app_pass_2026@localhost:5432/radha_ai';

async function check() {
  const pool = new Pool({ connectionString });
  const client = await pool.connect();
  try {
    const hotelsRes = await client.query('SELECT * FROM hotels');
    console.log('HOTELS:', hotelsRes.rows);

    const usersRes = await client.query('SELECT * FROM users');
    console.log('USERS:', usersRes.rows);

    const checkExpiry = await client.query('SELECT id, email, password_changed_at, created_at FROM users');
    for (const row of checkExpiry.rows) {
      const changedAt = new Date(row.password_changed_at || row.created_at);
      const daysSinceChange = Math.floor((Date.now() - changedAt.getTime()) / 86400000);
      const daysRemaining = 90 - daysSinceChange;
      console.log(`User ${row.email}: changedAt=${changedAt.toISOString()}, daysSince=${daysSinceChange}, remaining=${daysRemaining}, expired=${daysRemaining <= 0}`);
    }
  } catch (err: any) {
    console.error('ERROR:', err.message);
  } finally {
    client.release();
    await pool.end();
  }
}


check();
