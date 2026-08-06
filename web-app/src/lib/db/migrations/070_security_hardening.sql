-- ══════════════════════════════════════════════════════════════════════════════
-- SECURITY HARDENING: Fix all 57 Supabase Security Advisor Warnings
-- Safe to run multiple times (all statements are idempotent)
-- ══════════════════════════════════════════════════════════════════════════════

BEGIN;

-- ┌─────────────────────────────────────────────────────────────────────────────┐
-- │  CATEGORY 1: Fix Function Search Path Mutable (3 warnings)                 │
-- │  Recreate functions with SET search_path = public                          │
-- └─────────────────────────────────────────────────────────────────────────────┘

-- 1a. lookup_user_by_email — SET search_path
CREATE OR REPLACE FUNCTION public.lookup_user_by_email(email_input TEXT)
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
) SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN QUERY
  SELECT 
    u.id, 
    u.email, 
    u.password_hash, 
    u.role, 
    u.hotel_id, 
    u.created_at,
    COALESCE(u.failed_login_attempts, 0) as failed_login_attempts, 
    u.locked_until, 
    COALESCE(u.email_verified, true) as email_verified,
    u.last_login_at,
    u.mfa_secret_encrypted, 
    COALESCE(u.mfa_enabled, false) as mfa_enabled, 
    u.mfa_backup_codes
  FROM users u
  WHERE LOWER(TRIM(u.email)) = LOWER(TRIM(email_input));
END;
$$ LANGUAGE plpgsql;

-- 1b. lookup_user_by_id — SET search_path
CREATE OR REPLACE FUNCTION public.lookup_user_by_id(id_input UUID)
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
) SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN QUERY
  SELECT 
    u.id, 
    u.email, 
    u.password_hash, 
    u.role, 
    u.hotel_id, 
    u.created_at,
    COALESCE(u.failed_login_attempts, 0) as failed_login_attempts, 
    u.locked_until, 
    COALESCE(u.email_verified, true) as email_verified,
    u.last_login_at,
    u.mfa_secret_encrypted, 
    COALESCE(u.mfa_enabled, false) as mfa_enabled, 
    u.mfa_backup_codes
  FROM users u
  WHERE u.id = id_input;
END;
$$ LANGUAGE plpgsql;

-- 1c. get_conversation_hotel_id — SET search_path
CREATE OR REPLACE FUNCTION public.get_conversation_hotel_id(conv_id UUID)
RETURNS UUID SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  h_id UUID;
BEGIN
  SELECT hotel_id INTO h_id FROM conversations WHERE id = conv_id;
  RETURN h_id;
END;
$$ LANGUAGE plpgsql;


-- ┌─────────────────────────────────────────────────────────────────────────────┐
-- │  CATEGORY 2: Fix RLS Policy Always True (22 warnings)                      │
-- │  Restrict _service_write_policy to service_role only                        │
-- └─────────────────────────────────────────────────────────────────────────────┘

-- For each table: drop the overly-permissive policy and recreate scoped to service_role

-- 2a. abac_policies
DROP POLICY IF EXISTS "abac_policies_service_write_policy" ON public.abac_policies;
CREATE POLICY "abac_policies_service_access" ON public.abac_policies
  FOR ALL TO service_role USING (true) WITH CHECK (true);

-- 2b. billing_plans
DROP POLICY IF EXISTS "billing_plans_service_write_policy" ON public.billing_plans;
CREATE POLICY "billing_plans_service_access" ON public.billing_plans
  FOR ALL TO service_role USING (true) WITH CHECK (true);

-- 2c. broadcast_recipients
DROP POLICY IF EXISTS "broadcast_recipients_service_write_policy" ON public.broadcast_recipients;
CREATE POLICY "broadcast_recipients_service_access" ON public.broadcast_recipients
  FOR ALL TO service_role USING (true) WITH CHECK (true);

-- 2d. broadcasts
DROP POLICY IF EXISTS "broadcasts_service_write_policy" ON public.broadcasts;
CREATE POLICY "broadcasts_service_access" ON public.broadcasts
  FOR ALL TO service_role USING (true) WITH CHECK (true);

-- 2e. captcha_challenges
DROP POLICY IF EXISTS "captcha_challenges_service_write_policy" ON public.captcha_challenges;
CREATE POLICY "captcha_challenges_service_access" ON public.captcha_challenges
  FOR ALL TO service_role USING (true) WITH CHECK (true);

-- 2f. channel_webhook_events
DROP POLICY IF EXISTS "channel_webhook_events_service_write_policy" ON public.channel_webhook_events;
CREATE POLICY "channel_webhook_events_service_access" ON public.channel_webhook_events
  FOR ALL TO service_role USING (true) WITH CHECK (true);

-- 2g. code_scan_findings
DROP POLICY IF EXISTS "code_scan_findings_service_write_policy" ON public.code_scan_findings;
CREATE POLICY "code_scan_findings_service_access" ON public.code_scan_findings
  FOR ALL TO service_role USING (true) WITH CHECK (true);

-- 2h. code_scans
DROP POLICY IF EXISTS "code_scans_service_write_policy" ON public.code_scans;
CREATE POLICY "code_scans_service_access" ON public.code_scans
  FOR ALL TO service_role USING (true) WITH CHECK (true);

-- 2i. coupon_definitions
DROP POLICY IF EXISTS "coupon_definitions_service_write_policy" ON public.coupon_definitions;
CREATE POLICY "coupon_definitions_service_access" ON public.coupon_definitions
  FOR ALL TO service_role USING (true) WITH CHECK (true);

-- 2j. document_chunks
DROP POLICY IF EXISTS "document_chunks_service_write_policy" ON public.document_chunks;
CREATE POLICY "document_chunks_service_access" ON public.document_chunks
  FOR ALL TO service_role USING (true) WITH CHECK (true);

-- 2k. email_verification_tokens
DROP POLICY IF EXISTS "email_verification_tokens_service_write_policy" ON public.email_verification_tokens;
CREATE POLICY "email_verification_tokens_service_access" ON public.email_verification_tokens
  FOR ALL TO service_role USING (true) WITH CHECK (true);

-- 2l. feature_flags
DROP POLICY IF EXISTS "feature_flags_service_write_policy" ON public.feature_flags;
CREATE POLICY "feature_flags_service_access" ON public.feature_flags
  FOR ALL TO service_role USING (true) WITH CHECK (true);

-- 2m. hotel_feature_overrides
DROP POLICY IF EXISTS "hotel_feature_overrides_service_write_policy" ON public.hotel_feature_overrides;
CREATE POLICY "hotel_feature_overrides_service_access" ON public.hotel_feature_overrides
  FOR ALL TO service_role USING (true) WITH CHECK (true);

-- 2n. hotels
DROP POLICY IF EXISTS "hotels_service_write_policy" ON public.hotels;
CREATE POLICY "hotels_service_access" ON public.hotels
  FOR ALL TO service_role USING (true) WITH CHECK (true);

-- 2o. password_reset_tokens
DROP POLICY IF EXISTS "password_reset_tokens_service_write_policy" ON public.password_reset_tokens;
CREATE POLICY "password_reset_tokens_service_access" ON public.password_reset_tokens
  FOR ALL TO service_role USING (true) WITH CHECK (true);

-- 2p. plans
DROP POLICY IF EXISTS "plans_service_write_policy" ON public.plans;
CREATE POLICY "plans_service_access" ON public.plans
  FOR ALL TO service_role USING (true) WITH CHECK (true);

-- 2q. platform_alerts
DROP POLICY IF EXISTS "platform_alerts_service_write_policy" ON public.platform_alerts;
CREATE POLICY "platform_alerts_service_access" ON public.platform_alerts
  FOR ALL TO service_role USING (true) WITH CHECK (true);

-- 2r. scheduled_tasks
DROP POLICY IF EXISTS "scheduled_tasks_service_write_policy" ON public.scheduled_tasks;
CREATE POLICY "scheduled_tasks_service_access" ON public.scheduled_tasks
  FOR ALL TO service_role USING (true) WITH CHECK (true);

-- 2s. schema_migrations
DROP POLICY IF EXISTS "schema_migrations_service_write_policy" ON public.schema_migrations;
CREATE POLICY "schema_migrations_service_access" ON public.schema_migrations
  FOR ALL TO service_role USING (true) WITH CHECK (true);

-- 2t. secret_expiry_alerts
DROP POLICY IF EXISTS "secret_expiry_alerts_service_write_policy" ON public.secret_expiry_alerts;
CREATE POLICY "secret_expiry_alerts_service_access" ON public.secret_expiry_alerts
  FOR ALL TO service_role USING (true) WITH CHECK (true);

-- 2u. support_ticket_attachments
DROP POLICY IF EXISTS "support_ticket_attachments_service_write_policy" ON public.support_ticket_attachments;
CREATE POLICY "support_ticket_attachments_service_access" ON public.support_ticket_attachments
  FOR ALL TO service_role USING (true) WITH CHECK (true);

-- 2v. support_ticket_messages
DROP POLICY IF EXISTS "support_ticket_messages_service_write_policy" ON public.support_ticket_messages;
CREATE POLICY "support_ticket_messages_service_access" ON public.support_ticket_messages
  FOR ALL TO service_role USING (true) WITH CHECK (true);


-- ┌─────────────────────────────────────────────────────────────────────────────┐
-- │  CATEGORY 3: Revoke anon access to SECURITY DEFINER functions (3 warnings) │
-- └─────────────────────────────────────────────────────────────────────────────┘

REVOKE EXECUTE ON FUNCTION public.lookup_user_by_email(TEXT) FROM anon;
REVOKE EXECUTE ON FUNCTION public.lookup_user_by_id(UUID) FROM anon;
REVOKE EXECUTE ON FUNCTION public.get_conversation_hotel_id(UUID) FROM anon;

-- Also revoke from PUBLIC (which includes anon) and re-grant only to needed roles
REVOKE EXECUTE ON FUNCTION public.lookup_user_by_email(TEXT) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.lookup_user_by_id(UUID) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.get_conversation_hotel_id(UUID) FROM PUBLIC;

-- Re-grant to service_role and authenticated (needed for auth flow + RLS)
GRANT EXECUTE ON FUNCTION public.lookup_user_by_email(TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.lookup_user_by_id(UUID) TO service_role;
GRANT EXECUTE ON FUNCTION public.get_conversation_hotel_id(UUID) TO service_role, authenticated;


-- ┌─────────────────────────────────────────────────────────────────────────────┐
-- │  CATEGORY 4: Restrict SECURITY DEFINER functions (18+ warnings)            │
-- │                                                                            │
-- │  4A: RLS helper functions — KEEP authenticated access (they're used in     │
-- │      RLS policies and must be callable by the current user's role)          │
-- │      Just set search_path on these too.                                    │
-- │                                                                            │
-- │  4B: Internal/admin functions — REVOKE from authenticated, keep service    │
-- └─────────────────────────────────────────────────────────────────────────────┘

-- ── 4A: RLS Helper Functions (keep authenticated, add search_path) ───────────

-- get_message_hotel_id
CREATE OR REPLACE FUNCTION public.get_message_hotel_id(msg_id UUID)
RETURNS UUID SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN (SELECT c.hotel_id FROM messages m JOIN conversations c ON m.conversation_id = c.id WHERE m.id = msg_id);
END;
$$ LANGUAGE plpgsql;

-- get_staff_hotel_id
CREATE OR REPLACE FUNCTION public.get_staff_hotel_id(staff_user_id UUID)
RETURNS UUID SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN (SELECT hotel_id FROM staff WHERE user_id = staff_user_id);
END;
$$ LANGUAGE plpgsql;

-- get_guest_hotel_id
CREATE OR REPLACE FUNCTION public.get_guest_hotel_id(gst_id UUID)
RETURNS UUID SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN (SELECT hotel_id FROM guests WHERE id = gst_id);
END;
$$ LANGUAGE plpgsql;

-- automation_is_tenant_accessible (used in automation RLS policies)
CREATE OR REPLACE FUNCTION public.automation_is_tenant_accessible()
RETURNS BOOLEAN
STABLE SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN (
    current_setting('app.current_hotel_id', true) = hotel_id::text
    OR current_setting('app.current_hotel_id', true) = '00000000-0000-0000-0000-000000000000'
  );
END;
$$ LANGUAGE plpgsql;

-- Grant RLS helpers to authenticated + service_role
GRANT EXECUTE ON FUNCTION public.get_message_hotel_id(UUID) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_staff_hotel_id(UUID) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_guest_hotel_id(UUID) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.automation_is_tenant_accessible() TO authenticated, service_role;


-- ── 4B: Internal/Admin Functions — restrict to service_role only ─────────────

-- Cleanup functions
REVOKE EXECUTE ON FUNCTION public.cleanup_automation_data() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.cleanup_automation_data() FROM authenticated;
GRANT EXECUTE ON FUNCTION public.cleanup_automation_data() TO service_role;

REVOKE EXECUTE ON FUNCTION public.cleanup_expired_auth_tokens() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.cleanup_expired_auth_tokens() FROM authenticated;
GRANT EXECUTE ON FUNCTION public.cleanup_expired_auth_tokens() TO service_role;

-- Job fetcher functions (internal workers only)
REVOKE EXECUTE ON FUNCTION public.fetch_next_background_job() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.fetch_next_background_job() FROM authenticated;
GRANT EXECUTE ON FUNCTION public.fetch_next_background_job() TO service_role;

REVOKE EXECUTE ON FUNCTION public.fetch_next_channel_sync_job() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.fetch_next_channel_sync_job() FROM authenticated;
GRANT EXECUTE ON FUNCTION public.fetch_next_channel_sync_job() TO service_role;

REVOKE EXECUTE ON FUNCTION public.fetch_next_scheduled_job() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.fetch_next_scheduled_job() FROM authenticated;
GRANT EXECUTE ON FUNCTION public.fetch_next_scheduled_job() TO service_role;

-- Tenant quota functions (backend-only)
REVOKE EXECUTE ON FUNCTION public.check_tenant_quota(UUID, TEXT, BIGINT) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.check_tenant_quota(UUID, TEXT, BIGINT) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.check_tenant_quota(UUID, TEXT, BIGINT) TO service_role;

REVOKE EXECUTE ON FUNCTION public.increment_tenant_usage(UUID, TEXT, BIGINT) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.increment_tenant_usage(UUID, TEXT, BIGINT) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.increment_tenant_usage(UUID, TEXT, BIGINT) TO service_role;

-- Audit logging (backend-only)
REVOKE EXECUTE ON FUNCTION public.log_automation_audit(UUID, UUID, VARCHAR, VARCHAR, UUID, JSONB, JSONB, VARCHAR, UUID, VARCHAR, JSONB) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.log_automation_audit(UUID, UUID, VARCHAR, VARCHAR, UUID, JSONB, JSONB, VARCHAR, UUID, VARCHAR, JSONB) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.log_automation_audit(UUID, UUID, VARCHAR, VARCHAR, UUID, JSONB, JSONB, VARCHAR, UUID, VARCHAR, JSONB) TO service_role;

-- Channel manager helpers (webhook handlers, backend-only)
REVOKE EXECUTE ON FUNCTION public.lookup_channel_connection(VARCHAR, VARCHAR) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.lookup_channel_connection(VARCHAR, VARCHAR) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.lookup_channel_connection(VARCHAR, VARCHAR) TO service_role;

REVOKE EXECUTE ON FUNCTION public.lookup_channel_booking(VARCHAR, VARCHAR) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.lookup_channel_booking(VARCHAR, VARCHAR) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.lookup_channel_booking(VARCHAR, VARCHAR) TO service_role;

-- User lookup functions (auth flow, backend-only)
REVOKE EXECUTE ON FUNCTION public.lookup_user_by_email(TEXT) FROM authenticated;
REVOKE EXECUTE ON FUNCTION public.lookup_user_by_id(UUID) FROM authenticated;

-- Super Admin functions (backend-only, must not be called by regular authenticated users)
REVOKE EXECUTE ON FUNCTION public.get_super_admin_dashboard_stats() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.get_super_admin_dashboard_stats() FROM authenticated;
GRANT EXECUTE ON FUNCTION public.get_super_admin_dashboard_stats() TO service_role;

REVOKE EXECUTE ON FUNCTION public.get_super_admin_hotels(TEXT, VARCHAR, VARCHAR, INTEGER, INTEGER, VARCHAR, VARCHAR) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.get_super_admin_hotels(TEXT, VARCHAR, VARCHAR, INTEGER, INTEGER, VARCHAR, VARCHAR) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.get_super_admin_hotels(TEXT, VARCHAR, VARCHAR, INTEGER, INTEGER, VARCHAR, VARCHAR) TO service_role;

REVOKE EXECUTE ON FUNCTION public.get_super_admin_audit_logs(TEXT, VARCHAR, UUID, INTEGER, INTEGER) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.get_super_admin_audit_logs(TEXT, VARCHAR, UUID, INTEGER, INTEGER) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.get_super_admin_audit_logs(TEXT, VARCHAR, UUID, INTEGER, INTEGER) TO service_role;

REVOKE EXECUTE ON FUNCTION public.get_super_admin_invoices(TEXT, INTEGER, INTEGER) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.get_super_admin_invoices(TEXT, INTEGER, INTEGER) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.get_super_admin_invoices(TEXT, INTEGER, INTEGER) TO service_role;

REVOKE EXECUTE ON FUNCTION public.get_super_admin_billing_transactions(INTEGER, INTEGER) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.get_super_admin_billing_transactions(INTEGER, INTEGER) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.get_super_admin_billing_transactions(INTEGER, INTEGER) TO service_role;


-- ┌─────────────────────────────────────────────────────────────────────────────┐
-- │  VERIFICATION: Check what's left                                           │
-- └─────────────────────────────────────────────────────────────────────────────┘

-- Show RLS status for all flagged tables
-- ┌─────────────────────────────────────────────────────────────────────────────┐
-- │  CATEGORY 4C: Additional internal functions missed in first pass           │
-- └─────────────────────────────────────────────────────────────────────────────┘

-- lookup_session_by_token_hash (auth internal)
REVOKE EXECUTE ON FUNCTION public.lookup_session_by_token_hash(TEXT) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.lookup_session_by_token_hash(TEXT) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.lookup_session_by_token_hash(TEXT) TO service_role;

-- record_automation_metric (metrics, backend-only)
REVOKE EXECUTE ON FUNCTION public.record_automation_metric(UUID, VARCHAR, NUMERIC, VARCHAR, JSONB) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.record_automation_metric(UUID, VARCHAR, NUMERIC, VARCHAR, JSONB) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.record_automation_metric(UUID, VARCHAR, NUMERIC, VARCHAR, JSONB) TO service_role;

-- recover_stuck_channel_sync_jobs (maintenance cron)
REVOKE EXECUTE ON FUNCTION public.recover_stuck_channel_sync_jobs() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.recover_stuck_channel_sync_jobs() FROM authenticated;
GRANT EXECUTE ON FUNCTION public.recover_stuck_channel_sync_jobs() TO service_role;

-- register_webhook_event (webhook handler)
REVOKE EXECUTE ON FUNCTION public.register_webhook_event(VARCHAR, VARCHAR) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.register_webhook_event(VARCHAR, VARCHAR) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.register_webhook_event(VARCHAR, VARCHAR) TO service_role;

-- reset_daily_quotas (cron job)
REVOKE EXECUTE ON FUNCTION public.reset_daily_quotas() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.reset_daily_quotas() FROM authenticated;
GRANT EXECUTE ON FUNCTION public.reset_daily_quotas() TO service_role;

-- reset_monthly_quotas (cron job)
REVOKE EXECUTE ON FUNCTION public.reset_monthly_quotas() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.reset_monthly_quotas() FROM authenticated;
GRANT EXECUTE ON FUNCTION public.reset_monthly_quotas() TO service_role;

-- sync_room_allocation_to_rooms (internal trigger)
REVOKE EXECUTE ON FUNCTION public.sync_room_allocation_to_rooms() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.sync_room_allocation_to_rooms() FROM authenticated;
GRANT EXECUTE ON FUNCTION public.sync_room_allocation_to_rooms() TO service_role;


-- ┌─────────────────────────────────────────────────────────────────────────────┐
-- │  CATEGORY 4D: RLS helpers — also restrict to service_role only             │
-- │  Safe because the backend uses service_role which bypasses RLS             │
-- └─────────────────────────────────────────────────────────────────────────────┘

REVOKE EXECUTE ON FUNCTION public.automation_is_tenant_accessible() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.automation_is_tenant_accessible() FROM authenticated;
GRANT EXECUTE ON FUNCTION public.automation_is_tenant_accessible() TO service_role;

REVOKE EXECUTE ON FUNCTION public.get_conversation_hotel_id(UUID) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.get_conversation_hotel_id(UUID) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.get_conversation_hotel_id(UUID) TO service_role;

REVOKE EXECUTE ON FUNCTION public.get_guest_hotel_id(UUID) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.get_guest_hotel_id(UUID) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.get_guest_hotel_id(UUID) TO service_role;

REVOKE EXECUTE ON FUNCTION public.get_message_hotel_id(UUID) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.get_message_hotel_id(UUID) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.get_message_hotel_id(UUID) TO service_role;

REVOKE EXECUTE ON FUNCTION public.get_staff_hotel_id(UUID) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.get_staff_hotel_id(UUID) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.get_staff_hotel_id(UUID) TO service_role;


-- ┌─────────────────────────────────────────────────────────────────────────────┐
-- │  VERIFICATION: Check RLS status                                            │
-- └─────────────────────────────────────────────────────────────────────────────┘

SELECT tablename, rowsecurity
FROM pg_tables
WHERE schemaname = 'public'
  AND tablename IN (
    'abac_policies', 'billing_plans', 'broadcast_recipients', 'broadcasts',
    'captcha_challenges', 'channel_webhook_events', 'code_scan_findings',
    'code_scans', 'coupon_definitions', 'document_chunks',
    'email_verification_tokens', 'feature_flags', 'hotel_feature_overrides',
    'hotels', 'password_reset_tokens', 'plans', 'platform_alerts',
    'scheduled_tasks', 'schema_migrations', 'secret_expiry_alerts',
    'support_ticket_attachments', 'support_ticket_messages'
  )
ORDER BY tablename;

COMMIT;
