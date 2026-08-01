import { Pool } from 'pg';
import bcrypt from 'bcryptjs';
import fs from 'fs';
import path from 'path';

function loadEnv() {
  ['.env', '.env.local'].forEach((fileName) => {
    const envPath = path.join(process.cwd(), fileName);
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
  });
}

loadEnv();

const rawConnectionString = process.env.DATABASE_URL;
const isLocal = rawConnectionString?.includes('localhost') || rawConnectionString?.includes('127.0.0.1');

const connectionString = isLocal && rawConnectionString?.includes('radha_app:radha_secure_app_pass_2026')
  ? rawConnectionString.replace('radha_app:radha_secure_app_pass_2026', 'postgres:password')
  : (rawConnectionString || 'postgresql://postgres:password@localhost:5432/radha_ai');

const pool = new Pool({ 
  connectionString,
  ssl: isLocal ? false : { rejectUnauthorized: false }
});

function generateBookingReference(): string {
  const d = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  let r = '';
  for (let i = 0; i < 4; i++) r += chars[Math.floor(Math.random() * chars.length)];
  return `RDH-${d}-${r}`;
}

async function seed() {
  const client = await pool.connect();
  try {
    console.log('[Seed] Seeding database using superuser connection...');
    await client.query('BEGIN');

    // Enable all table triggers / disable RLS temporarily during setup by bypassing
    await client.query("SET LOCAL app.current_hotel_id = ''");

    // 1. Seed Billing Plans
    console.log('[Seed] Seeding billing plans...');
    await client.query(`
      CREATE TABLE IF NOT EXISTS billing_plans (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        plan_code VARCHAR(50) UNIQUE NOT NULL,
        name VARCHAR(100) NOT NULL,
        description TEXT,
        category VARCHAR(50) DEFAULT 'hotel',
        billing_cycle VARCHAR(20) DEFAULT 'monthly',
        base_price NUMERIC(12,2) NOT NULL DEFAULT 0.00,
        currency VARCHAR(3) DEFAULT 'INR',
        is_active BOOLEAN DEFAULT true,
        sort_order INT DEFAULT 1,
        created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
      );

      INSERT INTO billing_plans (plan_code, name, description, category, billing_cycle, base_price, currency, is_active, sort_order)
      VALUES
        ('starter', 'Starter Plan', 'Basic hotel management', 'hotel', 'monthly', 4999.00, 'INR', true, 1),
        ('growth', 'Growth Plan', 'Growth plan for mid-sized hotels', 'hotel', 'monthly', 8999.00, 'INR', true, 2),
        ('business', 'Business Plan', 'Advanced hotel management with AI', 'hotel', 'monthly', 15999.00, 'INR', true, 3),
        ('enterprise', 'Enterprise Plan', 'Full enterprise suite', 'hotel', 'monthly', 49999.00, 'INR', true, 4),
        ('trial', 'Trial Plan', 'Trial plan for testing', 'hotel', 'monthly', 0.00, 'INR', true, 5)
      ON CONFLICT (plan_code) DO UPDATE
      SET name = EXCLUDED.name, description = EXCLUDED.description, base_price = EXCLUDED.base_price, currency = EXCLUDED.currency;

      ALTER TABLE plans ADD COLUMN IF NOT EXISTS plan_code VARCHAR(50);
      ALTER TABLE plans ADD COLUMN IF NOT EXISTS description TEXT;
      ALTER TABLE plans ADD COLUMN IF NOT EXISTS base_price NUMERIC(12,2) DEFAULT 0.00;
      ALTER TABLE plans ADD COLUMN IF NOT EXISTS currency VARCHAR(3) DEFAULT 'INR';
      ALTER TABLE plans ADD COLUMN IF NOT EXISTS is_active BOOLEAN DEFAULT true;
      ALTER TABLE plans DROP CONSTRAINT IF EXISTS plans_name_check;
      DO $$
      DECLARE r RECORD;
      BEGIN
          FOR r IN (SELECT column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'plans' AND is_nullable = 'NO' AND column_name NOT IN ('id', 'name')) LOOP
              EXECUTE format('ALTER TABLE plans ALTER COLUMN %I DROP NOT NULL', r.column_name);
          END LOOP;
      END $$;

      INSERT INTO plans (id, plan_code, name, description, base_price, currency, is_active)
      SELECT id, plan_code, name, description, base_price, currency, is_active FROM billing_plans
      ON CONFLICT DO NOTHING;
    `);

    // 2. Insert 5 Hotels
    console.log('[Seed] Seeding 5 hotels...');
    const hotels = [
      {
        id: '11111111-1111-1111-1111-111111111111',
        name: 'Sanjay Grand Hotel',
        plan: 'enterprise',
        status: 'active'
      },
      {
        id: '11111111-1111-1111-1111-222222222222',
        name: 'Sanjay Starter Inn',
        plan: 'starter',
        status: 'active'
      },
      {
        id: '11111111-1111-1111-1111-333333333333',
        name: 'Sanjay Growth Lodge',
        plan: 'growth',
        status: 'active'
      },
      {
        id: '11111111-1111-1111-1111-444444444444',
        name: 'Sanjay Business Suites',
        plan: 'business',
        status: 'active'
      },
      {
        id: '11111111-1111-1111-1111-555555555555',
        name: 'Sanjay Trial Resort',
        plan: 'trial',
        status: 'active'
      }
    ];

    for (const h of hotels) {
      await client.query(`
        INSERT INTO hotels (id, name, model_config, settings, status)
        VALUES ($1, $2, $3, $4, $5)
        ON CONFLICT (id) DO UPDATE 
        SET name = EXCLUDED.name, status = EXCLUDED.status
      `, [
        h.id,
        h.name,
        JSON.stringify({ provider: 'groq', model: 'llama-3.3-70b-versatile' }),
        JSON.stringify({ provider_priority: ['groq', 'gemini', 'openai', 'grok'] }),
        h.status
      ]);
    }

    // 3. Insert Demo Users
    console.log('[Seed] Seeding demo users...');
    const passwordHash = await bcrypt.hash('password123', 10);
    const usersToSeed = [
      // Global Super Admin
      {
        id: '33333333-3333-3333-3333-333333333333',
        email: 'admin@radha.ai',
        role: 'Super Admin',
        name: 'Super Admin',
        hotel_id: null,
      },
      // Hotel 1 Admin & staff
      {
        id: '44444444-4444-4444-4444-444444444444',
        email: 'hoteladmin@radha.ai',
        role: 'Hotel Admin',
        name: 'Hotel Admin (Grand)',
        hotel_id: '11111111-1111-1111-1111-111111111111',
      },
      {
        id: '55555555-5555-5555-5555-555555555555',
        email: 'manager@radha.ai',
        role: 'Manager',
        name: 'Manager (Grand)',
        hotel_id: '11111111-1111-1111-1111-111111111111',
      },
      {
        id: '66666666-6666-6666-6666-666666666666',
        email: 'reception@radha.ai',
        role: 'Receptionist',
        name: 'Receptionist (Grand)',
        hotel_id: '11111111-1111-1111-1111-111111111111',
      },
      {
        id: '77777777-7777-7777-7777-777777777777',
        email: 'housekeeping@radha.ai',
        role: 'Staff',
        name: 'Housekeeper (Grand)',
        hotel_id: '11111111-1111-1111-1111-111111111111',
      },
      {
        id: '22222222-2222-2222-2222-222222222222',
        email: 'admin@hotel.com',
        role: 'Hotel Admin',
        name: 'Hotel Owner (Grand)',
        hotel_id: '11111111-1111-1111-1111-111111111111',
      },
      // Hotel 2 Admin (Starter)
      {
        id: '44444444-4444-4444-4444-222222222222',
        email: 'hoteladmin-starter@radha.ai',
        role: 'Hotel Admin',
        name: 'Hotel Admin (Starter)',
        hotel_id: '11111111-1111-1111-1111-222222222222',
      },
      // Hotel 3 Admin (Growth)
      {
        id: '44444444-4444-4444-4444-333333333333',
        email: 'hoteladmin-growth@radha.ai',
        role: 'Hotel Admin',
        name: 'Hotel Admin (Growth)',
        hotel_id: '11111111-1111-1111-1111-333333333333',
      },
      // Hotel 4 Admin (Business)
      {
        id: '44444444-4444-4444-4444-444444444444',
        email: 'hoteladmin-business@radha.ai',
        role: 'Hotel Admin',
        name: 'Hotel Admin (Business)',
        hotel_id: '11111111-1111-1111-1111-444444444444',
      },
      // Hotel 5 Admin (Trial)
      {
        id: '44444444-4444-4444-4444-555555555555',
        email: 'hoteladmin-trial@radha.ai',
        role: 'Hotel Admin',
        name: 'Hotel Admin (Trial)',
        hotel_id: '11111111-1111-1111-1111-555555555555',
      }
    ];

    for (const u of usersToSeed) {
      await client.query(`
        INSERT INTO users (id, email, password_hash, role, hotel_id, email_verified, name)
        VALUES ($1, $2, $3, $4, $5, true, $6)
        ON CONFLICT (id) DO UPDATE
        SET email = EXCLUDED.email, password_hash = EXCLUDED.password_hash, role = EXCLUDED.role, hotel_id = EXCLUDED.hotel_id, name = EXCLUDED.name
      `, [
        u.id,
        u.email,
        passwordHash,
        u.role,
        u.hotel_id,
        u.name
      ]);

      if (u.role === 'Receptionist' || u.role === 'Staff' || u.role === 'Manager') {
        await client.query(`
          INSERT INTO staff (user_id, hotel_id, status)
          VALUES ($1, $2, 'offline')
          ON CONFLICT (user_id) DO NOTHING
        `, [
          u.id,
          u.hotel_id
        ]);
      }
    }

    // 4. Seed Subscriptions & Invoices for all 5 hotels
    console.log('[Seed] Seeding subscriptions and invoices...');
    await client.query(`
      ALTER TABLE subscriptions DROP CONSTRAINT IF EXISTS subscriptions_status_check;
      ALTER TABLE subscriptions ALTER COLUMN trial_ends_at DROP NOT NULL;
      ALTER TABLE subscriptions ALTER COLUMN plan_id DROP NOT NULL;
      ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS auto_renew BOOLEAN DEFAULT true;
      ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS next_billing_date TIMESTAMPTZ;
      ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS payment_method VARCHAR(50) DEFAULT 'credit_card';
      ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS trial_start TIMESTAMPTZ;
      ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS trial_end TIMESTAMPTZ;
      ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS cancelled_at TIMESTAMPTZ;
      ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS current_period_start TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP;
      ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS current_period_end TIMESTAMPTZ DEFAULT (CURRENT_TIMESTAMP + INTERVAL '30 days');

      ALTER TABLE invoices ALTER COLUMN amount DROP NOT NULL;
      DO $$
      DECLARE r RECORD;
      BEGIN
          FOR r IN (SELECT column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'invoices' AND is_nullable = 'NO' AND column_name NOT IN ('id', 'hotel_id')) LOOP
              EXECUTE format('ALTER TABLE invoices ALTER COLUMN %I DROP NOT NULL', r.column_name);
          END LOOP;
      END $$;
      ALTER TABLE invoices ADD COLUMN IF NOT EXISTS subscription_id UUID;
      ALTER TABLE invoices ADD COLUMN IF NOT EXISTS invoice_number VARCHAR(50);
      ALTER TABLE invoices ADD COLUMN IF NOT EXISTS billing_reason VARCHAR(50);
      ALTER TABLE invoices ADD COLUMN IF NOT EXISTS currency VARCHAR(3) DEFAULT 'INR';
      ALTER TABLE invoices ADD COLUMN IF NOT EXISTS subtotal NUMERIC(12,2) DEFAULT 0.00;
      ALTER TABLE invoices ADD COLUMN IF NOT EXISTS tax NUMERIC(12,2) DEFAULT 0.00;
      ALTER TABLE invoices ADD COLUMN IF NOT EXISTS total NUMERIC(12,2) DEFAULT 0.00;
      ALTER TABLE invoices ADD COLUMN IF NOT EXISTS amount_paid NUMERIC(12,2) DEFAULT 0.00;
      ALTER TABLE invoices ADD COLUMN IF NOT EXISTS amount_due NUMERIC(12,2) DEFAULT 0.00;
      ALTER TABLE invoices ADD COLUMN IF NOT EXISTS due_date TIMESTAMPTZ;
      ALTER TABLE invoices ADD COLUMN IF NOT EXISTS paid_at TIMESTAMPTZ;
      ALTER TABLE invoices ADD COLUMN IF NOT EXISTS payment_method VARCHAR(50) DEFAULT 'credit_card';
    `);
    for (const h of hotels) {
      // Find corresponding billing plan
      const planRes = await client.query('SELECT id, base_price FROM billing_plans WHERE plan_code = $1', [h.plan]);
      if (planRes.rows.length === 0) continue;
      const planId = planRes.rows[0].id;
      const basePrice = parseFloat(planRes.rows[0].base_price);

      // Create subscription
      let subId = crypto.randomUUID();
      const existingSub = await client.query('SELECT id FROM subscriptions WHERE hotel_id = $1 LIMIT 1', [h.id]);
      if (existingSub.rows.length > 0) {
        subId = existingSub.rows[0].id;
        await client.query(`
          UPDATE subscriptions 
          SET plan_id = $1, status = $2, current_period_start = CURRENT_DATE - INTERVAL '15 days', current_period_end = CURRENT_DATE + INTERVAL '15 days', trial_end = $3
          WHERE id = $4
        `, [
          planId,
          h.plan === 'trial' ? 'trialing' : 'active',
          h.plan === 'trial' ? new Date(Date.now() + 15 * 24 * 60 * 60 * 1000) : null,
          subId
        ]);
      } else {
        await client.query(`
          INSERT INTO subscriptions (id, hotel_id, plan_id, status, current_period_start, current_period_end, auto_renew, trial_end)
          VALUES ($1, $2, $3, $4, CURRENT_DATE - INTERVAL '15 days', CURRENT_DATE + INTERVAL '15 days', true, $5)
        `, [
          subId,
          h.id,
          planId,
          h.plan === 'trial' ? 'trialing' : 'active',
          h.plan === 'trial' ? new Date(Date.now() + 15 * 24 * 60 * 60 * 1000) : null
        ]);
      }

      // Create Invoice if it's not a free trial plan
      if (basePrice > 0) {
        await client.query(`
          INSERT INTO invoices (id, hotel_id, subscription_id, invoice_number, status, currency, subtotal, tax_amount, discount_amount, total_amount, amount_paid, due_date, paid_at)
          VALUES ($1, $2, $3, $4, 'paid', 'INR', $5, $6, 0.00, $7, $7, CURRENT_DATE - INTERVAL '10 days', CURRENT_TIMESTAMP - INTERVAL '10 days')
          ON CONFLICT DO NOTHING
        `, [
          crypto.randomUUID(),
          h.id,
          subId,
          `INV-${Date.now().toString().slice(-6)}-${h.plan.toUpperCase()}`,
          basePrice,
          basePrice * 0.18, // 18% GST
          basePrice * 1.18
        ]);
      }
    }

    // 5. Seed Rooms & Room Types for all 5 Hotels
    console.log('[Seed] Seeding rooms and room types for all hotels...');
    for (const h of hotels) {
      const stdRoomTypeId = crypto.randomUUID();
      const dlxRoomTypeId = crypto.randomUUID();

      await client.query(`
        INSERT INTO room_types (id, hotel_id, name, description, capacity, base_price, bed_type, room_size, breakfast_included)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, true)
        ON CONFLICT DO NOTHING
      `, [
        stdRoomTypeId,
        h.id,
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
        ON CONFLICT DO NOTHING
      `, [
        dlxRoomTypeId,
        h.id,
        'Deluxe Room',
        'Luxurious room with city views.',
        2,
        6500,
        'King Bed',
        '450 sq ft'
      ]);

      // Seed 2 rooms per hotel into room_allocations (trigger will automatically sync to rooms)
      await client.query(`
        INSERT INTO room_allocations (id, hotel_id, room_number, room_type_id, floor, capacity, base_price, status)
        VALUES ($1, $2, '101', $3, 1, 2, 2500, 'available')
        ON CONFLICT (hotel_id, room_number) DO NOTHING
      `, [crypto.randomUUID(), h.id, stdRoomTypeId]);

      await client.query(`
        INSERT INTO room_allocations (id, hotel_id, room_number, room_type_id, floor, capacity, base_price, status)
        VALUES ($1, $2, '102', $3, 1, 2, 6500, 'available')
        ON CONFLICT (hotel_id, room_number) DO NOTHING
      `, [crypto.randomUUID(), h.id, dlxRoomTypeId]);

      // 6. Seed Guests & Bookings
      const guestId = crypto.randomUUID();
      await client.query(`
        INSERT INTO guests (id, hotel_id, name, email, phone)
        VALUES ($1, $2, $3, $4, $5)
        ON CONFLICT DO NOTHING
      `, [
        guestId,
        h.id,
        'John Doe',
        `johndoe-${h.plan}@example.com`,
        '+15550199'
      ]);

      // Find one room of this hotel to book
      const roomRes = await client.query('SELECT id FROM rooms WHERE hotel_id = $1 LIMIT 1', [h.id]);
      let roomId = null;
      if (roomRes.rows.length > 0) {
        roomId = roomRes.rows[0].id;
        await client.query(`
          INSERT INTO bookings (id, hotel_id, guest_id, room_id, booking_reference, check_in, check_out, subtotal, tax_amount, discount_amount, total_amount, payment_status, status, source)
          VALUES ($1, $2, $3, $4, $5, CURRENT_DATE - INTERVAL '2 days', CURRENT_DATE + INTERVAL '2 days', 5000.00, 900.00, 0.00, 5900.00, 'paid', 'confirmed', 'website')
          ON CONFLICT DO NOTHING
        `, [
          crypto.randomUUID(),
          h.id,
          guestId,
          roomId,
          generateBookingReference()
        ]);
      }

      // Seed Conversation to link with AI and WhatsApp usage
      const convId = crypto.randomUUID();
      await client.query(`
        INSERT INTO conversations (id, hotel_id, guest_id, status, platform)
        VALUES ($1, $2, $3, 'active', 'whatsapp')
        ON CONFLICT DO NOTHING
      `, [convId, h.id, guestId]);

      // Seed Message to satisfy foreign key constraints for message_id in usage tables
      const msgId = crypto.randomUUID();
      await client.query(`
        INSERT INTO messages (id, conversation_id, sender_type, message, sender_name)
        VALUES ($1, $2, 'guest', 'Hello', 'John Doe')
        ON CONFLICT DO NOTHING
      `, [msgId, convId]);

      // 7. Seed AI Usage Logs
      await client.query(`
        INSERT INTO ai_token_logs (id, hotel_id, conversation_id, message_id, prompt_tokens, completion_tokens, provider, model_name, status, cost)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
        ON CONFLICT DO NOTHING
      `, [
        crypto.randomUUID(),
        h.id,
        convId,
        msgId,
        150,
        280,
        'groq',
        'llama-3.3-70b-versatile',
        'success',
        0.00086
      ]);

      // 8. Seed Storage (Knowledge Documents)
      await client.query(`
        INSERT INTO knowledge_documents (id, hotel_id, title, content, type, status, file_size_bytes, file_url)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
        ON CONFLICT DO NOTHING
      `, [
        crypto.randomUUID(),
        h.id,
        'Welcome Guide PDF',
        'Welcome to our hotel! Check-in starts at 2 PM.',
        'pdf',
        'processed',
        1024 * 350, // 350 KB
        'https://example.com/welcome.pdf'
      ]);

      // 9. Seed WhatsApp Usage Costs
      await client.query(`
        INSERT INTO whatsapp_message_costs (id, hotel_id, conversation_id, message_id, cost, timestamp, category, message_type, direction)
        VALUES ($1, $2, $3, $4, $5, CURRENT_TIMESTAMP - INTERVAL '1 hour', 'utility', 'text', 'outbound')
        ON CONFLICT DO NOTHING
      `, [
        crypto.randomUUID(),
        h.id,
        convId,
        msgId,
        0.035,
      ]);
    }

    await client.query('COMMIT');
    console.log('[Seed Completed] 5 Hotels, Billing Plans, Subscriptions, Invoices, Rooms, Users, Bookings, AI, Storage, and WhatsApp logs seeded successfully.');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('[Seed Failed] Error during seeding:', err);
    throw err;
  } finally {
    client.release();
    await pool.end();
  }
}

seed().catch(err => {
  console.error('Fatal seed failure:', err);
  process.exit(1);
});
