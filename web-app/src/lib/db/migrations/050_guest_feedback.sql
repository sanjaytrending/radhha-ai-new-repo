-- Migration 050: Guest Feedback Table and Row Level Security
CREATE TABLE IF NOT EXISTS guest_feedback (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  hotel_id UUID NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
  booking_id UUID REFERENCES bookings(id) ON DELETE SET NULL,
  guest_id UUID REFERENCES guests(id) ON DELETE CASCADE,
  conversation_id UUID REFERENCES conversations(id) ON DELETE SET NULL,
  rating DECIMAL(3, 2) CHECK (rating >= 1.00 AND rating <= 5.00),
  review TEXT,
  source VARCHAR(50) NOT NULL CHECK (source IN ('WhatsApp', 'Dashboard', 'Email')),
  created_by VARCHAR(50) NOT NULL CHECK (created_by IN ('AI', 'Guest', 'Staff')),
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP NOT NULL
);

-- Enable RLS on guest_feedback
ALTER TABLE guest_feedback ENABLE ROW LEVEL SECURITY;

-- Dynamic isolation policy using session context config
CREATE POLICY guest_feedback_isolation_policy ON guest_feedback
  FOR ALL
  USING (hotel_id = NULLIF(current_setting('app.current_hotel_id', true), '')::UUID);

CREATE INDEX IF NOT EXISTS idx_guest_feedback_hotel ON guest_feedback(hotel_id);
CREATE INDEX IF NOT EXISTS idx_guest_feedback_booking ON guest_feedback(booking_id);
