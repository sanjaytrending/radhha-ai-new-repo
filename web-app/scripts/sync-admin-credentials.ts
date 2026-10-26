import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });
import { Pool } from 'pg';
import bcrypt from 'bcryptjs';
import fs from 'fs';
import path from 'path';

function loadEnv() {
  const envPath = path.join(process.cwd(), '.env.local');
  if (fs.existsSync(envPath)) {
    const content = fs.readFileSync(envPath, 'utf8');
    content.split('\n').forEach((line) => {
      const match = line.match(/^\s*([\w.-]+)\s*=\s*(.*)?\s*$/);
      if (match) {
        const key = match[1];
        let value = match[2] || '';
        if (value.startsWith('"') && value.endsWith('"')) {
          value = value.substring(1, value.length - 1);
        } else if (value.startsWith("'") && value.endsWith("'")) {
          value = value.substring(1, value.length - 1);
        }
        if (!process.env[key]) {
          process.env[key] = value.trim();
        }
      }
    });
  }
}

loadEnv();


const DATABASE_URL = process.env.DATABASE_URL || process.env.DIRECT_URL || process.env.SUPABASE_DB_URL;
const isLocal = DATABASE_URL?.includes('127.0.0.1') || DATABASE_URL?.includes('localhost');

const pool = new Pool({
  connectionString: DATABASE_URL,
  ssl: isLocal ? false : { rejectUnauthorized: false }
});

async function main() {
  const isProduction = process.env.NODE_ENV === 'production';
  const shouldSeed = process.env.SEED_DEV_ADMIN === 'true';

  if (isProduction || !shouldSeed) {
    console.log('[db:migrate] Seeding dev admin accounts bypassed (NODE_ENV=production or SEED_DEV_ADMIN!=true).');
    return;
  }

  const defaultPassword = process.env.ADMIN_DEFAULT_PASSWORD || process.env.SUPER_ADMIN_PASSWORD;
  if (!defaultPassword) {
    console.error('[db:migrate] Skipping dev admin seeding: ADMIN_DEFAULT_PASSWORD environment variable is not configured.');
    return;
  }

  const client = await pool.connect();
  try {
    const passwordHash = bcrypt.hashSync(defaultPassword, 10);

    // 1. Ensure Super Admin exists & set password
    const superAdminEmail = 'admin@radha.ai';
    const saCheck = await client.query('SELECT id FROM users WHERE LOWER(email) = LOWER($1)', [superAdminEmail]);
    if (saCheck.rowCount === 0) {
      await client.query(`
        INSERT INTO users (id, email, password_hash, role, email_verified, name)
        VALUES ('33333333-3333-3333-3333-333333333333', $1, $2, 'Super Admin', true, 'Super Admin')
      `, [superAdminEmail, passwordHash]);
      console.log(`Created Super Admin: ${superAdminEmail}`);
    } else {
      await client.query('UPDATE users SET password_hash = $1, email_verified = true WHERE LOWER(email) = LOWER($2)', [passwordHash, superAdminEmail]);
      console.log(`Updated Super Admin password: ${superAdminEmail}`);
    }

    // 2. Ensure Hotel Admin exists & set password
    const hotelAdminEmail = 'admin@hotel.com';
    let hotelRes = await client.query('SELECT id FROM hotels ORDER BY created_at ASC LIMIT 1');
    let hotelId = hotelRes.rows[0]?.id;

    if (!hotelId) {
      const defaultHotelId = '11111111-1111-1111-1111-111111111111';
      await client.query(`
        INSERT INTO hotels (id, name)
        VALUES ($1, 'Grand JJ Nexus Hotel')
        ON CONFLICT (id) DO NOTHING
      `, [defaultHotelId]);
      hotelId = defaultHotelId;
      console.log(`Created default hotel: Grand JJ Nexus Hotel (${hotelId})`);
    }

    const haCheck = await client.query('SELECT id FROM users WHERE LOWER(email) = LOWER($1)', [hotelAdminEmail]);
    if (haCheck.rowCount === 0) {
      await client.query(`
        INSERT INTO users (id, email, password_hash, role, hotel_id, email_verified, name)
        VALUES ('22222222-2222-2222-2222-222222222222', $1, $2, 'Hotel Admin', $3, true, 'Hotel Admin')
      `, [hotelAdminEmail, passwordHash, hotelId]);
      console.log(`Created Hotel Admin: ${hotelAdminEmail}`);
    } else {
      await client.query('UPDATE users SET password_hash = $1, email_verified = true WHERE LOWER(email) = LOWER($2)', [passwordHash, hotelAdminEmail]);
      console.log(`Updated Hotel Admin password: ${hotelAdminEmail}`);
    }

    // 3. Also update hoteladmin@radha.ai as alternative Hotel Admin
    await client.query('UPDATE users SET password_hash = $1, email_verified = true WHERE LOWER(email) = LOWER($2)', [passwordHash, 'hoteladmin@radha.ai']);

    console.log('\n✅ Accounts ready!');
  } catch (err: any) {
    console.error('Error setting up admin credentials:', err.message);
  } finally {
    client.release();
    await pool.end();
  }
}

main();
