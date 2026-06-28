-- ============================================================
-- Migration 025: Security Definer Helper Functions for RLS Lookups
-- ============================================================

CREATE OR REPLACE FUNCTION get_conversation_hotel_id(conv_id UUID)
RETURNS UUID SECURITY DEFINER AS $$
BEGIN
  RETURN (SELECT hotel_id FROM conversations WHERE id = conv_id);
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION get_message_hotel_id(msg_id UUID)
RETURNS UUID SECURITY DEFINER AS $$
BEGIN
  RETURN (SELECT c.hotel_id FROM messages m JOIN conversations c ON m.conversation_id = c.id WHERE m.id = msg_id);
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION get_staff_hotel_id(staff_user_id UUID)
RETURNS UUID SECURITY DEFINER AS $$
BEGIN
  RETURN (SELECT hotel_id FROM staff WHERE user_id = staff_user_id);
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION get_guest_hotel_id(gst_id UUID)
RETURNS UUID SECURITY DEFINER AS $$
BEGIN
  RETURN (SELECT hotel_id FROM guests WHERE id = gst_id);
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION lookup_user_by_id(id_input UUID)
RETURNS TABLE (
  id UUID,
  email VARCHAR,
  password_hash VARCHAR,
  role VARCHAR,
  hotel_id UUID,
  created_at TIMESTAMP WITH TIME ZONE,
  failed_login_attempts INTEGER,
  locked_until TIMESTAMP WITH TIME ZONE,
  email_verified BOOLEAN,
  last_login_at TIMESTAMP WITH TIME ZONE,
  mfa_secret_encrypted TEXT,
  mfa_enabled BOOLEAN,
  mfa_backup_codes JSONB
) SECURITY DEFINER AS $$
BEGIN
  RETURN QUERY
  SELECT 
    u.id, 
    u.email, 
    u.password_hash, 
    u.role, 
    u.hotel_id, 
    u.created_at,
    u.failed_login_attempts, 
    u.locked_until, 
    u.email_verified,
    u.last_login_at,
    u.mfa_secret_encrypted, 
    u.mfa_enabled, 
    u.mfa_backup_codes
  FROM users u
  WHERE u.id = id_input;
END;
$$ LANGUAGE plpgsql;
