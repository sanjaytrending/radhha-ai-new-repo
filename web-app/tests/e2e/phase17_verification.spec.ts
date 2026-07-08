import { test, expect } from '@playwright/test';
import { Pool } from 'pg';
import bcrypt from 'bcryptjs';
import * as crypto from 'crypto';

test.describe('Phase 17 Verification Suite (Asserting Fixes)', () => {
  let pool: Pool;
  const superAdminEmail = 'superadmin_test_17@alpha.com';
  const superAdminPassword = 'SuperAdminPassword123!';
  const hotelId = 'cc000000-1111-0000-0000-000000000001'; // Hotel A
  let deluxeRoomTypeId: string;

  test.beforeAll(async () => {
    const connectionString = 'postgresql://postgres:password@localhost:5432/radha_ai';
    pool = new Pool({ connectionString });
    const passwordHash = bcrypt.hashSync(superAdminPassword, 10);
    
    // Seed Super Admin user & Room images
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(`SELECT set_config('app.current_hotel_id', '', true)`);
      
      // 1. Seed Super Admin
      await client.query(
        `INSERT INTO users (id, email, password_hash, role, hotel_id)
         VALUES ('cc000000-1111-0000-0000-000000000170', $1, $2, 'Super Admin', NULL)
         ON CONFLICT (email) DO UPDATE SET password_hash = $2`,
        [superAdminEmail, passwordHash]
      );
      
      // Now set current hotel context for Room type and images
      await client.query(`SELECT set_config('app.current_hotel_id', $1, true)`, [hotelId]);
      
      // 2. Fetch or insert Deluxe Room room_type
      const rtRes = await client.query(
        "SELECT id FROM room_types WHERE LOWER(name) LIKE '%deluxe%' AND hotel_id = $1 LIMIT 1",
        [hotelId]
      );
      
      if (rtRes.rowCount && rtRes.rowCount > 0) {
        deluxeRoomTypeId = rtRes.rows[0].id;
      } else {
        const insertRt = await client.query(
          `INSERT INTO room_types (id, name, description, capacity, base_price, hotel_id)
           VALUES ('cc000000-1111-0000-0000-000000000172', 'Deluxe Room', 'Spacious deluxe room with premium views.', 2, 4500.00, $1)
           RETURNING id`,
          [hotelId]
        );
        deluxeRoomTypeId = insertRt.rows[0].id;
      }

      // 3. Seed Deluxe Room images in room_images
      await client.query("DELETE FROM room_images WHERE room_type_id = $1", [deluxeRoomTypeId]);
      await client.query(
        `INSERT INTO room_images (hotel_id, room_type_id, image_url, caption, display_order)
         VALUES ($1, $2, 'https://real-supabase.co/storage/v1/object/public/room-images/deluxe_bed.jpg', 'Deluxe Bed View', 1),
                ($1, $2, 'https://real-supabase.co/storage/v1/object/public/room-images/deluxe_bath.jpg', 'Deluxe Bathroom', 2)`,
        [hotelId, deluxeRoomTypeId]
      );

      // 4. Seed WhatsApp Account
      await client.query("DELETE FROM whatsapp_accounts WHERE phone_number_id = '1234567890'");
      await client.query(
        `INSERT INTO whatsapp_accounts (id, hotel_id, is_active, phone_number_id, waba_id, phone_number, verify_token)
         VALUES ('cc000000-1111-0000-0000-000000000175', $1, true, '1234567890', '987654321', '+1555123456', 'mock_verify_token')`,
        [hotelId]
      );

      // 5. Clean WhatsApp test state to prevent replay protection / state pollution
      await client.query("DELETE FROM whatsapp_webhook_replay WHERE webhook_message_id = 'wamid.room_img_test_success'");
      await client.query("DELETE FROM messages WHERE conversation_id IN (SELECT id FROM conversations WHERE guest_id IN (SELECT id FROM guests WHERE phone = '+1555010077'))");
      await client.query("DELETE FROM conversations WHERE guest_id IN (SELECT id FROM guests WHERE phone = '+1555010077')");
      await client.query("DELETE FROM guests WHERE phone = '+1555010077' AND hotel_id = $1", [hotelId]);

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
      
      // Set empty to delete Super Admin users and sessions
      await client.query(`SELECT set_config('app.current_hotel_id', '', true)`);
      await client.query('DELETE FROM users WHERE email = $1', [superAdminEmail]);
      await client.query("DELETE FROM user_sessions WHERE user_id = 'cc000000-1111-0000-0000-000000000170'");
      
      // Set hotel context to delete background jobs and room images
      await client.query(`SELECT set_config('app.current_hotel_id', $1, true)`, [hotelId]);
      await client.query("DELETE FROM background_jobs WHERE payload->>'test_id' = 'phase17_test'");
      await client.query("DELETE FROM room_images WHERE room_type_id = $1", [deluxeRoomTypeId]);
      await client.query("DELETE FROM whatsapp_accounts WHERE phone_number_id = '1234567890'");
      await client.query("DELETE FROM whatsapp_webhook_replay WHERE webhook_message_id = 'wamid.room_img_test_success'");
      await client.query("DELETE FROM messages WHERE conversation_id IN (SELECT id FROM conversations WHERE guest_id IN (SELECT id FROM guests WHERE phone = '+1555010077'))");
      await client.query("DELETE FROM conversations WHERE guest_id IN (SELECT id FROM guests WHERE phone = '+1555010077')");
      await client.query("DELETE FROM guests WHERE phone = '+1555010077' AND hotel_id = $1", [hotelId]);
      await client.query('COMMIT');
    } catch (e) {
      await client.query('ROLLBACK');
    } finally {
      client.release();
      await pool.end();
    }
  });

  // 1. Super Admin Login Success Test
  test('Super Admin Login succeeds and session is successfully created', async ({ page }) => {
    page.on('console', msg => console.log('BROWSER LOG:', msg.text()));
    page.on('pageerror', err => console.error('BROWSER ERROR:', err.message));
    await page.goto('/login');
    await page.fill('#login-email', superAdminEmail);
    await page.fill('#login-password', superAdminPassword);
    await page.click('#login-submit');
    
    // We expect the login to succeed now and redirect to /dashboard
    await page.waitForURL('**/dashboard');
    expect(page.url()).toContain('/dashboard');
  });

  // 2. Onboarding Flow Auto-Login Race Fix Test
  test('Onboarding Flow Auto-Login lands successfully on dashboard without cookie race redirect', async ({ page }) => {
    await page.goto('/onboarding');
    page.on('console', msg => console.log('PAGE LOG:', msg.text()));
    page.on('pageerror', err => console.error('PAGE ERROR:', err.message));
    
    // Step 1: Hotel Info
    const testEmail = `admin_onboard_${Date.now()}@test.com`;
    await page.fill('input[placeholder="e.g. The Grand Luxury Hotel"]', 'Test Onboarding Hotel');
    await page.fill('input[placeholder="Priya Sharma"]', 'Test Admin');
    await page.fill('input[placeholder="admin@yourhotel.com"]', testEmail);
    await page.fill('input[placeholder="••••••••••"]', 'OnboardPassword123!');
    await page.click('button:has-text("Continue")');

    // Step 2: Room Setup
    await page.click('button:has-text("Continue")');

    // Step 3: Branding & AI
    await page.click('button:has-text("Continue")');

    // Step 4: WhatsApp (Skip/Continue)
    await page.click('button:has-text("Continue")');

    // Step 5: Knowledge Base (Skip/Continue)
    await page.click('button:has-text("Continue")');

    // Step 6: Staff Accounts (Skip/Continue)
    await page.click('button:has-text("Continue")');

    // Step 7: Launch
    await page.click('button:has-text("Launch Hotel")');

    // The redirect should land and stay on /dashboard
    await page.waitForURL('**/dashboard');
    expect(page.url()).toContain('/dashboard');
    
    // Double check that we are still on dashboard after 1 second (no middleware kick out)
    await page.waitForTimeout(1000);
    expect(page.url()).toContain('/dashboard');
  });

  // 3. WhatsApp Room Image Retrieval Success Test
  test('WhatsApp Room Image request successfully retrieves and sends photos', async ({ request }) => {
    // Override app secret for timingSafeEqual HMAC checks in test env
    process.env.WHATSAPP_APP_SECRET = 'mock_app_secret_key_2026';
    process.env.WHATSAPP_DEV_MODE = 'true'; // Allow mock send

    const payload = {
      object: 'whatsapp_business_account',
      entry: [{
        id: '987654321',
        changes: [{
          value: {
            messaging_product: 'whatsapp',
            metadata: { display_phone_number: '1555123456', phone_number_id: '1234567890' },
            messages: [{ from: '+1555010077', id: 'wamid.room_img_test_success', text: { body: 'show deluxe room photos' }, type: 'text' }],
            contacts: [{ profile: { name: 'WhatsApp Guest' }, wa_id: '+1555010077' }]
          },
          field: 'messages'
        }]
      }]
    };

    const hmac = crypto.createHmac('sha256', 'mock_app_secret_key_2026');
    const signature = 'sha256=' + hmac.update(JSON.stringify(payload)).digest('hex');

    const res = await request.post('/api/whatsapp/webhook', {
      headers: {
        'Content-Type': 'application/json',
        'x-hub-signature-256': signature,
      },
      data: JSON.stringify(payload)
    });

    expect(res.status()).toBe(200);

    // Polling database up to 10 seconds for background AI responses to complete and write messages
    let descriptionSent = false;
    let imagesSent = false;
    
    for (let attempt = 0; attempt < 10; attempt++) {
      await new Promise(resolve => setTimeout(resolve, 1000));
      
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        await client.query("SELECT set_config('app.current_hotel_id', 'cc000000-1111-0000-0000-000000000001', true)");
        const msgRes = await client.query(
          "SELECT message, media_url FROM messages WHERE conversation_id IN (SELECT id FROM conversations WHERE guest_id IN (SELECT id FROM guests WHERE phone = '+1555010077')) ORDER BY timestamp DESC LIMIT 5"
        );
        await client.query("COMMIT");
        
        descriptionSent = msgRes.rows.some(r => r.message.includes('Details: Deluxe Room') || r.message.includes('Capacity:'));
        imagesSent = msgRes.rows.some(r => r.media_url !== null && r.media_url.includes('deluxe_bed.jpg'));
        
        if (descriptionSent && imagesSent) {
          break;
        }
      } catch (err) {
        // Suppress and retry
      } finally {
        client.release();
      }
    }

    expect(descriptionSent).toBe(true);
    expect(imagesSent).toBe(true);
  });

  // 4. Worker Processing Success Test (RLS Fixed)
  test('Worker successfully fetches and processes background jobs under fixed RLS functions', async () => {
    const client = await pool.connect();
    let jobId: string;
    try {
      await client.query('BEGIN');
      await client.query(`SELECT set_config('app.current_hotel_id', $1, true)`, [hotelId]);
      
      // Enqueue a test job
      const res = await client.query(
        `INSERT INTO background_jobs (hotel_id, job_type, payload, status)
         VALUES ($1, 'template_sync', '{"test_id": "phase17_test"}', 'queued')
         RETURNING id`,
         [hotelId]
      );
      jobId = res.rows[0].id;
      await client.query('COMMIT');
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }

    // Run the worker processPendingJobs function
    const { processPendingJobs } = await import('../../src/lib/jobs/worker');

    let processed = false;
    for (let i = 0; i < 10; i++) {
      await processPendingJobs();

      const checkClient = await pool.connect();
      try {
        await checkClient.query('BEGIN');
        await checkClient.query(`SELECT set_config('app.current_hotel_id', $1, true)`, [hotelId]);
        const checkRes = await checkClient.query(
          'SELECT status FROM background_jobs WHERE id = $1',
          [jobId]
        );
        await checkClient.query('COMMIT');
        if (checkRes.rows[0].status !== 'queued') {
          processed = true;
          break;
        }
      } finally {
        checkClient.release();
      }
      await new Promise(resolve => setTimeout(resolve, 500));
    }

    expect(processed).toBe(true);
  });
});
