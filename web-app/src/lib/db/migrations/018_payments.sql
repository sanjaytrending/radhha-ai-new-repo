-- ============================================================
-- Migration 018: Payments Table + Webhook Idempotency
-- Radha AI Phase 13B — Razorpay Integration
-- Idempotent, rollback-safe
-- ============================================================

CREATE TABLE IF NOT EXISTS payments (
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

-- Webhook idempotency table — prevents duplicate event processing
CREATE TABLE IF NOT EXISTS payment_webhook_events (
  id           UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id     TEXT        NOT NULL UNIQUE,  -- Razorpay X-Razorpay-Event-Id
  event_type   TEXT        NOT NULL,
  payload      JSONB       NOT NULL DEFAULT '{}',
  processed_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_pwe_event_id ON payment_webhook_events (event_id);

-- Auto-update payments.updated_at
CREATE OR REPLACE FUNCTION update_payments_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = CURRENT_TIMESTAMP;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_payments_updated_at ON payments;
CREATE TRIGGER trg_payments_updated_at
  BEFORE UPDATE ON payments
  FOR EACH ROW EXECUTE FUNCTION update_payments_updated_at();

-- RLS
ALTER TABLE payments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS payments_hotel_isolation ON payments;
CREATE POLICY payments_hotel_isolation ON payments
  USING (
    hotel_id = NULLIF(current_setting('app.current_hotel_id', true), '')::UUID
  );

ALTER TABLE payment_webhook_events ENABLE ROW LEVEL SECURITY;
-- Webhook events are system-level — accessible by service role only, no tenant policy needed.

-- Verify:
-- SELECT * FROM payments LIMIT 1;
-- SELECT * FROM payment_webhook_events LIMIT 1;
