-- Migration 049: Session Revocation Fix
-- Add revoked_at column to user_sessions table and update lookup function

BEGIN;

-- 1. Add revoked_at column if it does not exist
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 
        FROM information_schema.columns 
        WHERE table_name = 'user_sessions' 
          AND column_name = 'revoked_at'
    ) THEN
        ALTER TABLE user_sessions ADD COLUMN revoked_at TIMESTAMP WITH TIME ZONE;
    END IF;
END
$$;

-- 2. Populate revoked_at from existing boolean revoked column for backward compatibility
UPDATE user_sessions 
SET revoked_at = created_at 
WHERE revoked = TRUE AND revoked_at IS NULL;

-- 3. Recreate lookup_session_by_token_hash function to return the real s.revoked_at column
CREATE OR REPLACE FUNCTION lookup_session_by_token_hash(token_hash TEXT)
RETURNS TABLE (
  id UUID,
  user_id UUID,
  hotel_id UUID,
  expires_at TIMESTAMP WITH TIME ZONE,
  revoked_at TIMESTAMP WITH TIME ZONE
) SECURITY DEFINER AS $$
BEGIN
  RETURN QUERY
  SELECT s.id, s.user_id, s.hotel_id, s.expires_at, s.revoked_at
  FROM user_sessions s
  WHERE s.session_token_hash = token_hash;
END;
$$ LANGUAGE plpgsql;

-- 4. Grant execution privilege to radha_app
REVOKE EXECUTE ON FUNCTION lookup_session_by_token_hash(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION lookup_session_by_token_hash(TEXT) TO radha_app;

COMMIT;
