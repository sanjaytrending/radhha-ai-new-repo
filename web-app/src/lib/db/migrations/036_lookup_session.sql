-- ============================================================
-- Migration 036: Session Lookup Security Definer
-- Radha AI — Critical Fix for Session Verification RLS Bypass
-- ============================================================

-- Create SECURITY DEFINER function to bypass RLS for session verification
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
  SELECT s.id, s.user_id, s.hotel_id, s.expires_at,
         CASE WHEN s.revoked THEN s.created_at ELSE NULL END::timestamp with time zone as revoked_at
  FROM user_sessions s
  WHERE s.session_token_hash = token_hash;
END;
$$ LANGUAGE plpgsql;

-- Grant execution privilege to radha_app
REVOKE EXECUTE ON FUNCTION lookup_session_by_token_hash(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION lookup_session_by_token_hash(TEXT) TO radha_app;
