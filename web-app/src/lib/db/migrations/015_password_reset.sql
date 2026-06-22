-- ============================================================
-- Migration 015: Password Reset Tokens
-- Radha AI Phase 13B — Idempotent, rollback-safe
-- ============================================================

-- Create table only if not exists
CREATE TABLE IF NOT EXISTS password_reset_tokens (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash  TEXT NOT NULL UNIQUE,
  expires_at  TIMESTAMPTZ NOT NULL,
  used_at     TIMESTAMPTZ DEFAULT NULL,
  created_at  TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- Indexes (IF NOT EXISTS — idempotent)
CREATE INDEX IF NOT EXISTS idx_prt_token_hash  ON password_reset_tokens (token_hash);
CREATE INDEX IF NOT EXISTS idx_prt_user_id     ON password_reset_tokens (user_id);
CREATE INDEX IF NOT EXISTS idx_prt_expires_at  ON password_reset_tokens (expires_at);

-- Verify: SELECT * FROM password_reset_tokens LIMIT 1;
