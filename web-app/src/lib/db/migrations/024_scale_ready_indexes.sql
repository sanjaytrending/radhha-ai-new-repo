-- Migration 024: Add performance indexes for Scale Ready certification
-- Radha AI - High Concurrency Performance Index Tuning

-- 1. Index bookings by room_id and dates to accelerate room availability scans and locking
CREATE INDEX IF NOT EXISTS idx_bookings_room_dates ON bookings (room_id, check_in, check_out);

-- 2. Index room_blocks by room_id and date boundaries to optimize vacancy and maintenance queries
CREATE INDEX IF NOT EXISTS idx_room_blocks_room_dates ON room_blocks (room_id, start_time, end_time);

-- 3. Index user_sessions by user_id to optimize user login and logout cascades
CREATE INDEX IF NOT EXISTS idx_user_sessions_user_id ON user_sessions (user_id);

-- 4. Index conversations by guest_id to optimize messaging sync hooks
CREATE INDEX IF NOT EXISTS idx_conversations_guest ON conversations (guest_id);

-- 5. Index payments by booking_id to accelerate transaction audit mappings
CREATE INDEX IF NOT EXISTS idx_payments_booking ON payments (booking_id);

-- 6. Index booking_history by booking_id to accelerate history auditing and prevent FK deadlocks
CREATE INDEX IF NOT EXISTS idx_booking_history_booking ON booking_history (booking_id);

-- 7. Index booking_history by user_id to optimize user history cascades and queries
CREATE INDEX IF NOT EXISTS idx_booking_history_user ON booking_history (user_id);

