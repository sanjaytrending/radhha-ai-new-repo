-- ============================================================
-- Migration 017: MFA Columns + Backup Code Support
-- Radha AI Phase 13B — Idempotent, rollback-safe
-- ============================================================

-- Add MFA columns to users (safe to run multiple times)
ALTER TABLE users ADD COLUMN IF NOT EXISTS mfa_enabled           BOOLEAN   DEFAULT FALSE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS mfa_secret_encrypted  TEXT      DEFAULT NULL;
ALTER TABLE users ADD COLUMN IF NOT EXISTS mfa_backup_codes      TEXT[]    DEFAULT NULL;

-- Notifications table (also referenced by Phase 13B.8)
CREATE TABLE IF NOT EXISTS notifications (
  id           UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  hotel_id     UUID        NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
  type         VARCHAR(50) NOT NULL DEFAULT 'info',
  message      TEXT        NOT NULL,
  entity_type  VARCHAR(50) DEFAULT NULL,
  entity_id    UUID        DEFAULT NULL,
  metadata     JSONB       DEFAULT '{}',
  read         BOOLEAN     DEFAULT FALSE,
  read_at      TIMESTAMPTZ DEFAULT NULL,
  delivered_at TIMESTAMPTZ DEFAULT NULL,
  created_at   TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_notif_hotel_id  ON notifications (hotel_id);
CREATE INDEX IF NOT EXISTS idx_notif_unread    ON notifications (hotel_id, read) WHERE read = FALSE;
CREATE INDEX IF NOT EXISTS idx_notif_created   ON notifications (hotel_id, created_at DESC);

-- Add read_at/delivered_at/entity_type/entity_id/metadata if notifications table already existed without them
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS read_at      TIMESTAMPTZ DEFAULT NULL;
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS delivered_at TIMESTAMPTZ DEFAULT NULL;
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS entity_type  VARCHAR(50) DEFAULT NULL;
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS entity_id    UUID DEFAULT NULL;
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS metadata     JSONB DEFAULT '{}';

-- Stored function to cleanup expired auth tokens (called by a cron or maintenance job)
CREATE OR REPLACE FUNCTION cleanup_expired_auth_tokens() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER AS $$
BEGIN
  DELETE FROM password_reset_tokens      WHERE expires_at < NOW() - INTERVAL '24 hours';
  DELETE FROM email_verification_tokens  WHERE expires_at < NOW() - INTERVAL '24 hours';
END;
$$;

-- Stored function to bypass RLS and verify session tokens efficiently without transaction locks
CREATE OR REPLACE FUNCTION verify_user_session(p_session_token_hash TEXT)
RETURNS TABLE(hotel_id UUID, revoked BOOLEAN, expires_at TIMESTAMPTZ, last_active_at TIMESTAMPTZ)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN QUERY
  SELECT s.hotel_id, s.revoked, s.expires_at, s.last_active_at
  FROM user_sessions s
  WHERE s.session_token_hash = p_session_token_hash
  LIMIT 1;
END;
$$;

-- Grant EXECUTE privileges to the restricted application role
GRANT EXECUTE ON FUNCTION verify_user_session(TEXT) TO radha_app;

-- Drop the outdated check constraint on notification types (type safety is enforced in TypeScript)
ALTER TABLE notifications DROP CONSTRAINT IF EXISTS notifications_type_check;

-- Enable RLS
ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;

-- Verify:
-- SELECT mfa_enabled, mfa_secret_encrypted, mfa_backup_codes FROM users LIMIT 1;
-- SELECT read_at, delivered_at FROM notifications LIMIT 1;


