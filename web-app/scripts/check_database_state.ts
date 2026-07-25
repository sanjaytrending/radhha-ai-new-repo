import { Client } from 'pg';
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
        if (value.startsWith('"') && value.endsWith('"')) value = value.substring(1, value.length - 1);
        else if (value.startsWith("'") && value.endsWith("'")) value = value.substring(1, value.length - 1);
        process.env[key] = value.trim();
      }
    });
  }
}

loadEnv();

const rawConnectionString = process.env.DATABASE_URL;
if (!rawConnectionString) {
  console.error('[Error] DATABASE_URL is not defined.');
  process.exit(1);
}

// Bypassing RLS by connecting as superuser (postgres)
const isLocal = rawConnectionString.includes('localhost') || rawConnectionString.includes('127.0.0.1');
const connectionString = isLocal && rawConnectionString.includes('radha_app:radha_secure_app_pass_2026')
  ? rawConnectionString.replace('radha_app:radha_secure_app_pass_2026', 'postgres:password')
  : rawConnectionString;

async function run() {
  console.log('Connecting to database as superuser...');
  const client = new Client({ connectionString });
  await client.connect();

  try {
    console.log('\n--- 1. VERIFY MIGRATIONS TABLE STATE ---');
    try {
      const migrations = await client.query('SELECT * FROM schema_migrations ORDER BY applied_at ASC');
      console.log(`Total applied migrations: ${migrations.rowCount}`);
      migrations.rows.forEach(r => console.log(`  - ${r.name} (checksum: ${r.checksum}, applied_at: ${r.applied_at})`));
    } catch (e: any) {
      console.error('Error reading schema_migrations:', e.message);
    }

    console.log('\n--- 1.1 VERIFY HOTELS TABLE ---');
    try {
      const hotels = await client.query('SELECT id, name FROM hotels');
      console.log(`hotels count: ${hotels.rowCount}`);
      hotels.rows.forEach(r => console.log(`  - ID: ${r.id}, Name: ${r.name}`));
    } catch (e: any) {
      console.error('Error reading hotels:', e.message);
    }

    console.log('\n--- 2. VERIFY ROOM RELATED TABLE COUNTS (SUPERUSER bypasses RLS) ---');
    
    // room_types
    try {
      const rtCount = await client.query('SELECT COUNT(*) FROM room_types');
      console.log(`room_types count: ${rtCount.rows[0].count}`);
      
      const rtList = await client.query('SELECT id, name, capacity, base_price, hotel_id FROM room_types');
      console.log('room_types list:');
      rtList.rows.forEach(r => console.log(`  - ID: ${r.id}, Name: ${r.name}, Capacity: ${r.capacity}, BasePrice: ${r.base_price}, HotelID: ${r.hotel_id}`));
    } catch (e: any) {
      console.error('Error reading room_types:', e.message);
    }

    // room_allocations
    try {
      const raCount = await client.query('SELECT COUNT(*) FROM room_allocations');
      console.log(`room_allocations count: ${raCount.rows[0].count}`);
      
      const raList = await client.query('SELECT id, hotel_id, room_type_id, room_number, status FROM room_allocations LIMIT 10');
      console.log('room_allocations list (up to 10):');
      raList.rows.forEach(r => console.log(`  - ID: ${r.id}, HotelID: ${r.hotel_id}, RoomTypeID: ${r.room_type_id}, RoomNumber: ${r.room_number}, Status: ${r.status}`));
    } catch (e: any) {
      console.error('Error reading room_allocations:', e.message);
    }

    // rooms
    try {
      const roomsCount = await client.query('SELECT COUNT(*) FROM rooms');
      console.log(`rooms count: ${roomsCount.rows[0].count}`);
      
      const roomsList = await client.query('SELECT id, hotel_id, room_type_id, room_number, status FROM rooms LIMIT 10');
      console.log('rooms list (up to 10):');
      roomsList.rows.forEach(r => console.log(`  - ID: ${r.id}, HotelID: ${r.hotel_id}, RoomTypeID: ${r.room_type_id}, RoomNumber: ${r.room_number}, Status: ${r.status}`));
    } catch (e: any) {
      console.error('Error reading rooms:', e.message);
    }

    // bookings
    try {
      const bookingsCount = await client.query('SELECT COUNT(*) FROM bookings');
      console.log(`bookings count: ${bookingsCount.rows[0].count}`);
    } catch (e: any) {
      console.error('Error reading bookings:', e.message);
    }

    console.log('\n--- 3. ROOM TYPES TO ALLOCATIONS SYNCHRONIZATION ---');
    try {
      const syncCheck = await client.query(`
        SELECT 
            rt.id,
            rt.name,
            COUNT(ra.id) allocations
        FROM room_types rt
        LEFT JOIN room_allocations ra
        ON ra.room_type_id = rt.id
        GROUP BY rt.id, rt.name;
      `);
      syncCheck.rows.forEach(r => console.log(`  - RoomType: ${r.name} (ID: ${r.id}) -> Allocations: ${r.allocations}`));
    } catch (e: any) {
      console.error('Error running synchronization check query:', e.message);
    }

  } finally {
    await client.end();
  }
}

run().catch(e => console.error('Execution failed:', e));
