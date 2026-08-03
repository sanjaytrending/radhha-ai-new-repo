import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });
import { Pool } from 'pg';
import bcrypt from 'bcryptjs';

const pool = new Pool({ connectionString: process.env.DATABASE_URL });

async function main() {
  const client = await pool.connect();
  try {
    const email = 'testuser_y2j8ka@alpha.com';
    const pass = 'TestP@ss164!';

    console.log('Searching for email:', email);
    const res = await client.query('SELECT id, email, password_hash, role, hotel_id FROM users WHERE LOWER(TRIM(email)) = LOWER(TRIM($1))', [email]);
    console.log('Query rowCount:', res.rowCount);

    if (res.rowCount && res.rowCount > 0) {
      const user = res.rows[0];
      console.log('User found:', { id: user.id, email: user.email, role: user.role });
      const newHash = bcrypt.hashSync(pass, 10);
      await client.query('UPDATE users SET password_hash = $1 WHERE id = $2', [newHash, user.id]);
      console.log('Updated existing user password hash in DB!');
    } else {
      console.log('Creating testuser_y2j8ka@alpha.com in DB...');
      const hotelRes = await client.query('SELECT id FROM hotels ORDER BY created_at ASC LIMIT 1');
      const hotelId = hotelRes.rows[0]?.id || '11111111-1111-1111-1111-111111111111';
      const hash = bcrypt.hashSync(pass, 10);
      
      await client.query(`
        INSERT INTO users (id, email, password_hash, role, hotel_id, email_verified)
        VALUES (gen_random_uuid(), $1, $2, 'Hotel Admin', $3, true)
      `, [email, hash, hotelId]);
      
      console.log(`✅ Successfully created user "${email}" with password "${pass}" for hotel ${hotelId}!`);
    }

    // Also sync admin@hotel.com password to TestP@ss164!
    const adminHash = bcrypt.hashSync(pass, 10);
    await client.query('UPDATE users SET password_hash = $1 WHERE email IN ($2, $3)', [adminHash, 'admin@hotel.com', 'admin@radha.ai']);
    console.log('✅ Also reset admin@hotel.com and admin@radha.ai passwords to:', pass);
  } catch (err) {
    console.error('Error:', err);
  } finally {
    client.release();
    await pool.end();
  }
}

main();
