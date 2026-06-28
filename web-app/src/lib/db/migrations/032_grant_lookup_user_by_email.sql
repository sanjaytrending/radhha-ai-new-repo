-- ============================================================
-- Migration 032: Grant EXECUTE on lookup_user_by_email to radha_app
-- Radha AI — Critical Fix for Login Flow
-- ============================================================
-- Root cause of login failure: The lookup_user_by_email(text) function
-- is SECURITY DEFINER but radha_app role lacked EXECUTE privilege.
-- This caused the function to silently return empty results, leading
-- to "Invalid credentials" on every login attempt.

-- Grant EXECUTE on the credential lookup function
GRANT EXECUTE ON FUNCTION lookup_user_by_email(TEXT) TO radha_app;

-- Also grant EXECUTE on lookup_user_by_id for consistency (used in MFA flow)
GRANT EXECUTE ON FUNCTION lookup_user_by_id(TEXT) TO radha_app;

-- Grant EXECUTE on helper functions used throughout the app
GRANT EXECUTE ON FUNCTION get_conversation_hotel_id(TEXT) TO radha_app;
GRANT EXECUTE ON FUNCTION get_message_hotel_id(TEXT) TO radha_app;
GRANT EXECUTE ON FUNCTION get_staff_hotel_id(TEXT) TO radha_app;
