-- Migration 029: Phase 17 fixes (Worker RLS, Super Admin Login, Room Images)

-- ==========================================
-- 1. BACKGROUND WORKER RLS BYPASS
-- ==========================================

-- Create SECURITY DEFINER function to fetch next queued job across all hotels
CREATE OR REPLACE FUNCTION fetch_next_background_job()
RETURNS TABLE (
  id UUID,
  hotel_id UUID,
  job_type VARCHAR,
  status VARCHAR,
  payload JSONB,
  error TEXT,
  attempts INTEGER,
  max_attempts INTEGER
) SECURITY DEFINER AS $$
BEGIN
  RETURN QUERY
  SELECT j.id, j.hotel_id, j.job_type::VARCHAR, j.status::VARCHAR, j.payload, j.error, j.attempts, j.max_attempts
  FROM background_jobs j
  WHERE j.status = 'queued' 
    AND j.run_at <= CURRENT_TIMESTAMP 
    AND j.attempts < j.max_attempts
  ORDER BY j.created_at ASC
  LIMIT 1
  FOR UPDATE SKIP LOCKED;
END;
$$ LANGUAGE plpgsql;

-- Restrict function execution permissions to system/application role
REVOKE EXECUTE ON FUNCTION fetch_next_background_job() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION fetch_next_background_job() TO radha_app;


-- ==========================================
-- 2. SUPER ADMIN LOGIN & SESSION SCHEMA UPDATE
-- ==========================================

-- Drop NOT NULL constraint on user_sessions.hotel_id
ALTER TABLE user_sessions ALTER COLUMN hotel_id DROP NOT NULL;

-- Recreate users RLS policy to support hotel_id = NULL for Super Admins
DROP POLICY IF EXISTS hotel_isolation_policy ON users;
DROP POLICY IF EXISTS users_isolation ON users;

CREATE POLICY hotel_isolation_policy ON users
    FOR ALL
    USING (
      (hotel_id IS NULL AND NULLIF(current_setting('app.current_hotel_id', true), '') IS NULL)
      OR
      (hotel_id = NULLIF(current_setting('app.current_hotel_id', true), '')::UUID)
    );

-- Recreate user_sessions RLS policy to support hotel_id = NULL for Super Admins
DROP POLICY IF EXISTS user_sessions_isolation ON user_sessions;

CREATE POLICY user_sessions_isolation ON user_sessions
    FOR ALL
    USING (
      (hotel_id IS NULL AND NULLIF(current_setting('app.current_hotel_id', true), '') IS NULL)
      OR
      (hotel_id = NULLIF(current_setting('app.current_hotel_id', true), '')::UUID)
    );


-- ==========================================
-- 3. WHATSAPP ROOM IMAGES SCHEMA SETUP
-- ==========================================

-- Create room_images table for hotel room type photos
CREATE TABLE IF NOT EXISTS room_images (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    hotel_id UUID NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
    room_type_id UUID NOT NULL REFERENCES room_types(id) ON DELETE CASCADE,
    image_url TEXT NOT NULL,
    caption TEXT,
    display_order INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
);

-- Force RLS on room_images
ALTER TABLE room_images ENABLE ROW LEVEL SECURITY;
ALTER TABLE room_images FORCE ROW LEVEL SECURITY;

-- Isolation Policy for room_images
DROP POLICY IF EXISTS room_images_isolation ON room_images;
CREATE POLICY room_images_isolation ON room_images
    FOR ALL
    USING (hotel_id = NULLIF(current_setting('app.current_hotel_id', true), '')::UUID);

-- Indexes for performance
CREATE INDEX IF NOT EXISTS idx_room_images_room_type ON room_images(room_type_id);
CREATE INDEX IF NOT EXISTS idx_room_images_hotel ON room_images(hotel_id);

-- Ensure DML permission is granted to radha_app for application updates
GRANT SELECT, INSERT, UPDATE, DELETE ON room_images TO radha_app;
