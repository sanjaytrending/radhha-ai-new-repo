-- ============================================================
-- Migration 020: Production Application Role Setup
-- Radha AI Phase 15 — Security Hardening
-- ============================================================

-- Create radha_app non-superuser login role if it does not exist
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'radha_app') THEN
    -- In production, the password should be set via environment variable or SECURE password vault.
    CREATE ROLE radha_app WITH LOGIN PASSWORD 'radha_secure_app_pass_2026';
  END IF;
END
$$;

-- Grant database-level connection privileges
GRANT CONNECT ON DATABASE radha_ai TO radha_app;

-- Grant schema-level usage privileges
GRANT USAGE ON SCHEMA public TO radha_app;

-- Grant CRUD privileges on all existing tables in public schema
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO radha_app;

-- Grant USAGE and SELECT privileges on all sequences (for auto-generating IDs)
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO radha_app;

-- Configure default privileges for any tables and sequences created in the future
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO radha_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO radha_app;
