import { Client } from 'pg';
import fs from 'fs';
import path from 'path';

// Parse .env manually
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
        process.env[key] = value;
      }
    });
  }
}

loadEnv();

const connectionString = 'postgresql://postgres:password@localhost:5432/radha_ai';

async function run() {
  const client = new Client({ connectionString });
  await client.connect();

  console.log('[Recreate Payments] Dropping payments table...');
  await client.query('DROP TABLE IF EXISTS payments CASCADE;');

  console.log('[Recreate Payments] Creating payments table with Razorpay integration schema...');
  await client.query(`
    CREATE TABLE payments (
      id                   UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
      hotel_id             UUID        NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
      booking_id           UUID        NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
      guest_id             UUID        REFERENCES guests(id) ON DELETE SET NULL,

      -- Razorpay identifiers
      razorpay_order_id    TEXT        UNIQUE,
      razorpay_payment_id  TEXT        UNIQUE DEFAULT NULL,
      razorpay_signature   TEXT        DEFAULT NULL,

      -- Amount fields
      amount               NUMERIC(12,2) NOT NULL,
      currency             VARCHAR(3)  NOT NULL DEFAULT 'INR',

      -- Lifecycle: created → captured → failed | refunded
      status               VARCHAR(30) NOT NULL DEFAULT 'created',

      -- Payment method (card, upi, netbanking, etc.)
      method               VARCHAR(50) DEFAULT NULL,

      -- Refund tracking
      refund_id            TEXT        DEFAULT NULL,
      refund_amount        NUMERIC(12,2) DEFAULT NULL,
      refund_reason        TEXT        DEFAULT NULL,
      refunded_at          TIMESTAMPTZ DEFAULT NULL,

      -- Blob for raw Razorpay response
      metadata             JSONB       DEFAULT '{}',

      created_at           TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
      updated_at           TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
    );

    CREATE INDEX IF NOT EXISTS idx_payments_hotel_id        ON payments (hotel_id);
    CREATE INDEX IF NOT EXISTS idx_payments_booking_id      ON payments (booking_id);
    CREATE INDEX IF NOT EXISTS idx_payments_razorpay_order  ON payments (razorpay_order_id);
    CREATE INDEX IF NOT EXISTS idx_payments_status          ON payments (hotel_id, status);

    CREATE TABLE IF NOT EXISTS payment_webhook_events (
      id           UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
      event_id     TEXT        NOT NULL UNIQUE,  -- Razorpay X-Razorpay-Event-Id
      event_type   TEXT        NOT NULL,
      payload      JSONB       NOT NULL DEFAULT '{}',
      processed_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
    );

    CREATE INDEX IF NOT EXISTS idx_pwe_event_id ON payment_webhook_events (event_id);
  `);

    await client.query(`
      ALTER TABLE payments OWNER TO postgres;
      ALTER TABLE payment_webhook_events OWNER TO postgres;
      GRANT ALL PRIVILEGES ON TABLE payments TO radha_app;
      GRANT ALL PRIVILEGES ON TABLE payment_webhook_events TO radha_app;
      GRANT ALL PRIVILEGES ON TABLE payments TO public;
      GRANT ALL PRIVILEGES ON TABLE payment_webhook_events TO public;
    `);

  console.log('[Recreate Payments] Table payments recreated and permissions granted successfully!');
  await client.end();
}

run().catch(console.error);
