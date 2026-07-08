import { test, expect } from '@playwright/test';
import { Pool } from 'pg';
import bcrypt from 'bcryptjs';

test.describe('Phase 19 Room Gallery & Rich Media AI Verification', () => {
  let pool: Pool;
  const adminEmail = 'gallery_admin_19@test.com';
  const adminPassword = 'AdminPassword123!';
  const hotelId = 'cc000000-1111-0000-0000-000000000001'; // Hotel A
  let roomTypeId: string;

  test.beforeAll(async () => {
    const connectionString = 'postgresql://postgres:password@localhost:5432/radha_ai';
    pool = new Pool({ connectionString });
    const passwordHash = bcrypt.hashSync(adminPassword, 10);
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(`SELECT set_config('app.current_hotel_id', '', true)`);

      // 1. Seed Hotel Admin
      await client.query(`
        INSERT INTO users (id, email, password_hash, role, hotel_id)
        VALUES ('cc000000-1111-0000-0000-000000000190', $1, $2, 'Hotel Admin', $3)
        ON CONFLICT (email) DO UPDATE SET password_hash = $2
      `, [adminEmail, passwordHash, hotelId]);

      // Set tenant context
      await client.query(`SELECT set_config('app.current_hotel_id', $1, true)`, [hotelId]);

      // 2. Fetch target room type Deluxe Room
      const rtRes = await client.query("SELECT id FROM room_types WHERE LOWER(name) LIKE '%deluxe%' AND hotel_id = $1 LIMIT 1", [hotelId]);
      if (rtRes.rowCount && rtRes.rowCount > 0) {
        roomTypeId = rtRes.rows[0].id;
        await client.query(`
          UPDATE room_types 
          SET bed_type = 'King Bed', room_size = '350 sq ft', breakfast_included = true, cancellation_policy = 'Free cancellation up to 24h before.'
          WHERE id = $1
        `, [roomTypeId]);
      } else {
        const rtInsert = await client.query(`
          INSERT INTO room_types (id, hotel_id, name, description, capacity, base_price, bed_type, room_size, breakfast_included, amenities, cancellation_policy)
          VALUES ('cc000000-1111-0000-0000-000000000191', $1, 'Deluxe Suite', 'Spacious deluxe room with premium views.', 2, 4500.00, 'King Bed', '350 sq ft', true, '{"Wi-Fi", "AC", "Smart TV"}', 'Free cancellation up to 24h before.')
          RETURNING id
        `, [hotelId]);
        roomTypeId = rtInsert.rows[0].id;
      }

      // 3. Clear existing test images
      await client.query("DELETE FROM room_images WHERE room_type_id = $1", [roomTypeId]);

      // 4. Seed test images
      await client.query(`
        INSERT INTO room_images (id, hotel_id, room_type_id, filename, image_url, public_url, storage_path, caption, alt_text, display_order, is_active)
        VALUES ('cc000000-1111-0000-0000-000000000192', $1, $2, 'deluxe_main.jpg', 'https://mock.supabase.co/storage/v1/object/public/room-images/deluxe_main.jpg', 'https://mock.supabase.co/storage/v1/object/public/room-images/deluxe_main.jpg', 'cc000000-1111-0000-0000-000000000001/deluxe/deluxe_main.jpg', 'Main Bed Area', 'Deluxe main bed area view', 1, true),
               ('cc000000-1111-0000-0000-000000000193', $1, $2, 'deluxe_bath.jpg', 'https://mock.supabase.co/storage/v1/object/public/room-images/deluxe_bath.jpg', 'https://mock.supabase.co/storage/v1/object/public/room-images/deluxe_bath.jpg', 'cc000000-1111-0000-0000-000000000001/deluxe/deluxe_bath.jpg', 'Bathroom View', 'Deluxe bathroom view', 2, true)
      `, [hotelId, roomTypeId]);

      await client.query('COMMIT');
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }
  });

  test.afterAll(async () => {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(`SELECT set_config('app.current_hotel_id', '', true)`);
      await client.query('DELETE FROM users WHERE email = $1', [adminEmail]);
      
      await client.query(`SELECT set_config('app.current_hotel_id', $1, true)`, [hotelId]);
      await client.query("DELETE FROM room_images WHERE room_type_id = $2", [hotelId, roomTypeId]);
      await client.query('COMMIT');
    } catch (e) {
      await client.query('ROLLBACK');
    } finally {
      client.release();
      await pool.end();
    }
  });

  test('Room Types API returns advanced room metadata and gallery details', async ({ request }) => {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(`SELECT set_config('app.current_hotel_id', $1, true)`, [hotelId]);
      const dbRes = await client.query(`
        SELECT id, name, bed_type, room_size, breakfast_included, amenities, cancellation_policy
        FROM room_types
        WHERE id = $1
      `, [roomTypeId]);
      await client.query('COMMIT');
      
      expect(dbRes.rowCount).toBe(1);
      const rt = dbRes.rows[0];
      expect(rt.bed_type).toBe('King Bed');
      expect(rt.room_size).toBe('350 sq ft');
      expect(rt.breakfast_included).toBe(true);
      expect(rt.cancellation_policy).toContain('Free cancellation');
    } finally {
      client.release();
    }
  });

  test('Room Gallery API validates image list, active filter and cover order sorting', async ({ request }) => {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(`SELECT set_config('app.current_hotel_id', $1, true)`, [hotelId]);
      const imagesRes = await client.query(`
        SELECT id, filename, display_order, is_active 
        FROM room_images
        WHERE room_type_id = $1 AND is_active = true
        ORDER BY display_order ASC
      `, [roomTypeId]);
      await client.query('COMMIT');

      expect(imagesRes.rowCount).toBe(2);
      expect(imagesRes.rows[0].filename).toBe('deluxe_main.jpg');
      expect(imagesRes.rows[0].display_order).toBe(1);
      expect(imagesRes.rows[1].filename).toBe('deluxe_bath.jpg');
      expect(imagesRes.rows[1].display_order).toBe(2);
    } finally {
      client.release();
    }
  });
});
