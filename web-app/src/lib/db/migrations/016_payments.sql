-- ============================================================
-- Migration 016: Payments Table
-- Radha AI Phase 13B — Razorpay Integration
-- ============================================================

CREATE TABLE IF NOT EXISTS payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  hotel_id UUID NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
  booking_id UUID NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  guest_id UUID REFERENCES guests(id) ON DELETE SET NULL,

  -- Razorpay identifiers
  razorpay_order_id TEXT UNIQUE,
  razorpay_payment_id TEXT UNIQUE DEFAULT NULL,
  razorpay_signature TEXT DEFAULT NULL,

  -- Amount
  amount NUMERIC(12, 2) NOT NULL,
  currency VARCHAR(3) NOT NULL DEFAULT 'INR',

  -- Status lifecycle: created → captured → failed | refunded
  status VARCHAR(30) NOT NULL DEFAULT 'created',

  -- Payment method details
  method VARCHAR(50) DEFAULT NULL,

  -- Refund tracking
  refund_id TEXT DEFAULT NULL,
  refund_amount NUMERIC(12, 2) DEFAULT NULL,
  refund_reason TEXT DEFAULT NULL,
  refunded_at TIMESTAMPTZ DEFAULT NULL,

  -- Metadata blob (razorpay response, notes, etc.)
  metadata JSONB DEFAULT '{}',

  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_payments_hotel_id ON payments (hotel_id);
CREATE INDEX IF NOT EXISTS idx_payments_booking_id ON payments (booking_id);
CREATE INDEX IF NOT EXISTS idx_payments_razorpay_order ON payments (razorpay_order_id);
CREATE INDEX IF NOT EXISTS idx_payments_status ON payments (hotel_id, status);

-- Auto-update updated_at trigger
CREATE OR REPLACE FUNCTION update_payments_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = CURRENT_TIMESTAMP;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_payments_updated_at ON payments;
CREATE TRIGGER trg_payments_updated_at
  BEFORE UPDATE ON payments
  FOR EACH ROW EXECUTE FUNCTION update_payments_updated_at();

-- Enable RLS on payments table
ALTER TABLE payments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS payments_hotel_isolation ON payments;
CREATE POLICY payments_hotel_isolation ON payments
  USING (
    hotel_id::text = current_setting('app.current_hotel_id', true)
    OR current_setting('app.current_hotel_id', true) = ''
    OR current_setting('app.current_hotel_id', true) IS NULL
  );
