-- ══════════════════════════════════════════════════════════════════════════════
-- Migration 072: Fix Login Permissions (Critical Auth Fix)
--
-- Root Cause: Migration 070 (security hardening) revoked EXECUTE on
-- lookup_user_by_email(TEXT) and lookup_user_by_id(UUID) from PUBLIC
-- and only granted them back to service_role.
--
-- The application connects as 'postgres' (via Supabase pooler), NOT as
-- service_role. This caused lookup_user_by_email() to fail/return empty,
-- making ALL login attempts fail with "Invalid credentials".
--
-- This is the same bug that migration 032 previously fixed.
-- Safe to run multiple times (GRANT is idempotent).
-- ══════════════════════════════════════════════════════════════════════════════

BEGIN;

-- ┌─────────────────────────────────────────────────────────────────────────────┐
-- │  FIX 1: Re-grant EXECUTE on auth lookup functions to postgres + radha_app  │
-- │  These are required for the login flow (NextAuth authorize + MFA challenge) │
-- └─────────────────────────────────────────────────────────────────────────────┘

-- lookup_user_by_email — used in login flow (both MFA challenge and NextAuth authorize)
GRANT EXECUTE ON FUNCTION public.lookup_user_by_email(TEXT) TO postgres;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'radha_app') THEN
    EXECUTE 'GRANT EXECUTE ON FUNCTION public.lookup_user_by_email(TEXT) TO radha_app';
  END IF;
END $$;

-- lookup_user_by_id — used in MFA verification flow
GRANT EXECUTE ON FUNCTION public.lookup_user_by_id(UUID) TO postgres;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'radha_app') THEN
    EXECUTE 'GRANT EXECUTE ON FUNCTION public.lookup_user_by_id(UUID) TO radha_app';
  END IF;
END $$;

-- lookup_session_by_token_hash — used in session verification
GRANT EXECUTE ON FUNCTION public.lookup_session_by_token_hash(TEXT) TO postgres;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'radha_app') THEN
    EXECUTE 'GRANT EXECUTE ON FUNCTION public.lookup_session_by_token_hash(TEXT) TO radha_app';
  END IF;
END $$;


-- ┌─────────────────────────────────────────────────────────────────────────────┐
-- │  FIX 2: Re-grant EXECUTE on helper functions used throughout the app       │
-- └─────────────────────────────────────────────────────────────────────────────┘

GRANT EXECUTE ON FUNCTION public.get_conversation_hotel_id(UUID) TO postgres;
GRANT EXECUTE ON FUNCTION public.get_message_hotel_id(UUID) TO postgres;
GRANT EXECUTE ON FUNCTION public.get_staff_hotel_id(UUID) TO postgres;
GRANT EXECUTE ON FUNCTION public.get_guest_hotel_id(UUID) TO postgres;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'radha_app') THEN
    EXECUTE 'GRANT EXECUTE ON FUNCTION public.get_conversation_hotel_id(UUID) TO radha_app';
    EXECUTE 'GRANT EXECUTE ON FUNCTION public.get_message_hotel_id(UUID) TO radha_app';
    EXECUTE 'GRANT EXECUTE ON FUNCTION public.get_staff_hotel_id(UUID) TO radha_app';
    EXECUTE 'GRANT EXECUTE ON FUNCTION public.get_guest_hotel_id(UUID) TO radha_app';
  END IF;
END $$;


-- ┌─────────────────────────────────────────────────────────────────────────────┐
-- │  FIX 3: Re-grant internal functions that backend needs                     │
-- │  (These were also revoked from PUBLIC without granting to postgres)        │
-- └─────────────────────────────────────────────────────────────────────────────┘

GRANT EXECUTE ON FUNCTION public.automation_is_tenant_accessible() TO postgres;
GRANT EXECUTE ON FUNCTION public.cleanup_automation_data() TO postgres;
GRANT EXECUTE ON FUNCTION public.cleanup_expired_auth_tokens() TO postgres;
GRANT EXECUTE ON FUNCTION public.fetch_next_background_job() TO postgres;
GRANT EXECUTE ON FUNCTION public.fetch_next_channel_sync_job() TO postgres;
GRANT EXECUTE ON FUNCTION public.fetch_next_scheduled_job() TO postgres;
GRANT EXECUTE ON FUNCTION public.check_tenant_quota(UUID, TEXT, BIGINT) TO postgres;
GRANT EXECUTE ON FUNCTION public.increment_tenant_usage(UUID, TEXT, BIGINT) TO postgres;
GRANT EXECUTE ON FUNCTION public.record_automation_metric(UUID, VARCHAR, NUMERIC, VARCHAR, JSONB) TO postgres;
GRANT EXECUTE ON FUNCTION public.recover_stuck_channel_sync_jobs() TO postgres;
GRANT EXECUTE ON FUNCTION public.register_webhook_event(VARCHAR, VARCHAR) TO postgres;
GRANT EXECUTE ON FUNCTION public.reset_daily_quotas() TO postgres;
GRANT EXECUTE ON FUNCTION public.reset_monthly_quotas() TO postgres;
GRANT EXECUTE ON FUNCTION public.sync_room_allocation_to_rooms() TO postgres;
GRANT EXECUTE ON FUNCTION public.lookup_channel_connection(VARCHAR, VARCHAR) TO postgres;
GRANT EXECUTE ON FUNCTION public.lookup_channel_booking(VARCHAR, VARCHAR) TO postgres;
GRANT EXECUTE ON FUNCTION public.log_automation_audit(UUID, UUID, VARCHAR, VARCHAR, UUID, JSONB, JSONB, VARCHAR, UUID, VARCHAR, JSONB) TO postgres;

-- Super Admin functions
GRANT EXECUTE ON FUNCTION public.get_super_admin_dashboard_stats() TO postgres;
GRANT EXECUTE ON FUNCTION public.get_super_admin_hotels(TEXT, VARCHAR, VARCHAR, INTEGER, INTEGER, VARCHAR, VARCHAR) TO postgres;
GRANT EXECUTE ON FUNCTION public.get_super_admin_audit_logs(TEXT, VARCHAR, UUID, INTEGER, INTEGER) TO postgres;
GRANT EXECUTE ON FUNCTION public.get_super_admin_invoices(TEXT, INTEGER, INTEGER) TO postgres;
GRANT EXECUTE ON FUNCTION public.get_super_admin_billing_transactions(INTEGER, INTEGER) TO postgres;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'radha_app') THEN
    EXECUTE 'GRANT EXECUTE ON FUNCTION public.automation_is_tenant_accessible() TO radha_app';
    EXECUTE 'GRANT EXECUTE ON FUNCTION public.cleanup_automation_data() TO radha_app';
    EXECUTE 'GRANT EXECUTE ON FUNCTION public.cleanup_expired_auth_tokens() TO radha_app';
    EXECUTE 'GRANT EXECUTE ON FUNCTION public.fetch_next_background_job() TO radha_app';
    EXECUTE 'GRANT EXECUTE ON FUNCTION public.fetch_next_channel_sync_job() TO radha_app';
    EXECUTE 'GRANT EXECUTE ON FUNCTION public.fetch_next_scheduled_job() TO radha_app';
    EXECUTE 'GRANT EXECUTE ON FUNCTION public.check_tenant_quota(UUID, TEXT, BIGINT) TO radha_app';
    EXECUTE 'GRANT EXECUTE ON FUNCTION public.increment_tenant_usage(UUID, TEXT, BIGINT) TO radha_app';
    EXECUTE 'GRANT EXECUTE ON FUNCTION public.record_automation_metric(UUID, VARCHAR, NUMERIC, VARCHAR, JSONB) TO radha_app';
    EXECUTE 'GRANT EXECUTE ON FUNCTION public.recover_stuck_channel_sync_jobs() TO radha_app';
    EXECUTE 'GRANT EXECUTE ON FUNCTION public.register_webhook_event(VARCHAR, VARCHAR) TO radha_app';
    EXECUTE 'GRANT EXECUTE ON FUNCTION public.reset_daily_quotas() TO radha_app';
    EXECUTE 'GRANT EXECUTE ON FUNCTION public.reset_monthly_quotas() TO radha_app';
    EXECUTE 'GRANT EXECUTE ON FUNCTION public.sync_room_allocation_to_rooms() TO radha_app';
    EXECUTE 'GRANT EXECUTE ON FUNCTION public.lookup_channel_connection(VARCHAR, VARCHAR) TO radha_app';
    EXECUTE 'GRANT EXECUTE ON FUNCTION public.lookup_channel_booking(VARCHAR, VARCHAR) TO radha_app';
    EXECUTE 'GRANT EXECUTE ON FUNCTION public.log_automation_audit(UUID, UUID, VARCHAR, VARCHAR, UUID, JSONB, JSONB, VARCHAR, UUID, VARCHAR, JSONB) TO radha_app';
    EXECUTE 'GRANT EXECUTE ON FUNCTION public.get_super_admin_dashboard_stats() TO radha_app';
    EXECUTE 'GRANT EXECUTE ON FUNCTION public.get_super_admin_hotels(TEXT, VARCHAR, VARCHAR, INTEGER, INTEGER, VARCHAR, VARCHAR) TO radha_app';
    EXECUTE 'GRANT EXECUTE ON FUNCTION public.get_super_admin_audit_logs(TEXT, VARCHAR, UUID, INTEGER, INTEGER) TO radha_app';
    EXECUTE 'GRANT EXECUTE ON FUNCTION public.get_super_admin_invoices(TEXT, INTEGER, INTEGER) TO radha_app';
    EXECUTE 'GRANT EXECUTE ON FUNCTION public.get_super_admin_billing_transactions(INTEGER, INTEGER) TO radha_app';
  END IF;
END $$;


-- ┌─────────────────────────────────────────────────────────────────────────────┐
-- │  VERIFICATION: Confirm permissions are restored                            │
-- └─────────────────────────────────────────────────────────────────────────────┘

SELECT 
  p.proname AS function_name,
  r.rolname AS grantee,
  HAS_FUNCTION_PRIVILEGE(r.oid, p.oid, 'EXECUTE') AS can_execute
FROM pg_proc p
CROSS JOIN pg_roles r
WHERE p.proname IN ('lookup_user_by_email', 'lookup_user_by_id', 'lookup_session_by_token_hash')
  AND r.rolname IN ('postgres', 'radha_app', 'service_role', 'authenticated', 'anon')
  AND p.pronamespace = 'public'::regnamespace
ORDER BY p.proname, r.rolname;

COMMIT;
