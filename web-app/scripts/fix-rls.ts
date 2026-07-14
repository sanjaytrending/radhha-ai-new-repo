import { Client } from 'pg';
import * as dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.resolve(process.cwd(), '.env') });

const rawConnectionString = process.env.DATABASE_URL;
const connectionString = rawConnectionString?.includes('radha_app:radha_secure_app_pass_2026')
  ? rawConnectionString.replace('radha_app:radha_secure_app_pass_2026', 'postgres:password')
  : 'postgresql://postgres:password@localhost:5432/radha_ai';

async function fixRls() {
  const client = new Client({ connectionString });

  try {
    await client.connect();
    console.log('Connected to PostgreSQL as superuser to apply RLS fixes...');

    // Begin transaction
    await client.query('BEGIN');

    // 1. Fix payments RLS
    console.log('Enabling RLS and policies on payments table...');
    await client.query('ALTER TABLE payments ENABLE ROW LEVEL SECURITY;');
    await client.query('ALTER TABLE payments FORCE ROW LEVEL SECURITY;');
    await client.query('DROP POLICY IF EXISTS payments_hotel_isolation ON payments;');
    await client.query(`
      CREATE POLICY payments_hotel_isolation ON payments
      FOR ALL
      USING (hotel_id = NULLIF(current_setting('app.current_hotel_id', true), '')::UUID);
    `);

    // 2. Fix plans RLS
    console.log('Enabling RLS and policies on plans table...');
    await client.query('ALTER TABLE plans ENABLE ROW LEVEL SECURITY;');
    await client.query('ALTER TABLE plans FORCE ROW LEVEL SECURITY;');
    await client.query('DROP POLICY IF EXISTS plans_read_all ON plans;');
    await client.query(`
      CREATE POLICY plans_read_all ON plans
      FOR SELECT
      USING (true);
    `);

    // 3. Fix channel_webhook_events RLS
    console.log('Enabling RLS and policies on channel_webhook_events table...');
    await client.query('ALTER TABLE channel_webhook_events ENABLE ROW LEVEL SECURITY;');
    await client.query('ALTER TABLE channel_webhook_events FORCE ROW LEVEL SECURITY;');
    await client.query('DROP POLICY IF EXISTS channel_webhook_events_all ON channel_webhook_events;');
    await client.query(`
      CREATE POLICY channel_webhook_events_all ON channel_webhook_events
      FOR ALL
      USING (true);
    `);

    await client.query('COMMIT');
    console.log('Successfully enabled RLS policies on payments, plans, and channel_webhook_events.');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('Failed to enable RLS policies:', err);
    process.exit(1);
  } finally {
    await client.end();
  }
}

fixRls();
