import { Pool } from 'pg';
import bcrypt from 'bcryptjs';
import fs from 'fs';
import path from 'path';

function loadEnv() {
  const envPath = path.join(process.cwd(), '.env');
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
        process.env[key] = value.trim();
      }
    });
  }
}

loadEnv();

const rawConnectionString = process.env.DATABASE_URL;
const connectionString = rawConnectionString?.includes('radha_app:radha_secure_app_pass_2026')
  ? rawConnectionString.replace('radha_app:radha_secure_app_pass_2026', 'postgres:password')
  : 'postgresql://postgres:password@localhost:5432/radha_ai';

const pool = new Pool({ connectionString });

async function seed() {
  const client = await pool.connect();
  try {
    console.log('[Seed] Seeding database using superuser connection...');
    await client.query('BEGIN');

    // Enable all table triggers / disable RLS temporarily during setup by bypassing
    await client.query("SET LOCAL app.current_hotel_id = ''");

    const hotelId = '11111111-1111-1111-1111-111111111111';
    const userId = '22222222-2222-2222-2222-222222222222';
    const standardRoomTypeId = '33333333-3333-3333-3333-333333333333';
    const deluxeRoomTypeId = '44444444-4444-4444-4444-444444444444';

    // Insert Hotel
    await client.query(`
      INSERT INTO hotels (id, name, model_config, settings)
      VALUES ($1, $2, $3, $4)
      ON CONFLICT (id) DO UPDATE 
      SET name = EXCLUDED.name, model_config = EXCLUDED.model_config, settings = EXCLUDED.settings
    `, [
      hotelId,
      'Sanjay Grand Hotel',
      JSON.stringify({ provider: 'groq', model: 'llama-3.3-70b-versatile' }),
      JSON.stringify({ provider_priority: ['groq', 'gemini', 'openai', 'grok'] })
    ]);

    // Insert Hotel Admin User
    const passwordHash = await bcrypt.hash('password123', 10);
    await client.query(`
      INSERT INTO users (id, email, password_hash, role, hotel_id, email_verified)
      VALUES ($1, $2, $3, $4, $5, true)
      ON CONFLICT (id) DO UPDATE
      SET password_hash = EXCLUDED.password_hash, role = EXCLUDED.role, hotel_id = EXCLUDED.hotel_id
    `, [
      userId,
      'admin@hotel.com',
      passwordHash,
      'Hotel Admin',
      hotelId
    ]);

    // Insert Room Types
    await client.query(`
      INSERT INTO room_types (id, hotel_id, name, description, capacity, base_price, bed_type, room_size, breakfast_included)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, true)
      ON CONFLICT (id) DO NOTHING
    `, [
      standardRoomTypeId,
      hotelId,
      'Standard Room',
      'Cozy room for budget travelers.',
      2,
      2500,
      'Queen Bed',
      '250 sq ft'
    ]);

    await client.query(`
      INSERT INTO room_types (id, hotel_id, name, description, capacity, base_price, bed_type, room_size, breakfast_included)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, true)
      ON CONFLICT (id) DO NOTHING
    `, [
      deluxeRoomTypeId,
      hotelId,
      'Deluxe Room',
      'Luxurious room with city views.',
      2,
      6500,
      'King Bed',
      '450 sq ft'
    ]);

    // Insert Rooms
    await client.query(`
      INSERT INTO rooms (id, hotel_id, room_number, room_type_id, status)
      VALUES ($1, $2, $3, $4, $5)
      ON CONFLICT (id) DO NOTHING
    `, [
      '55555555-5555-5555-5555-555555555555',
      hotelId,
      '101',
      standardRoomTypeId,
      'available'
    ]);

    await client.query(`
      INSERT INTO rooms (id, hotel_id, room_number, room_type_id, status)
      VALUES ($1, $2, $3, $4, $5)
      ON CONFLICT (id) DO NOTHING
    `, [
      '66666666-6666-6666-6666-666666666666',
      hotelId,
      '102',
      deluxeRoomTypeId,
      'available'
    ]);

    await client.query('COMMIT');
    console.log('[Seed Completed] Sanjay Grand Hotel, admin@hotel.com (password123), and rooms have been seeded successfully.');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('[Seed Failed] Error during seeding:', err);
  } finally {
    client.release();
    await pool.end();
  }
}

seed();
