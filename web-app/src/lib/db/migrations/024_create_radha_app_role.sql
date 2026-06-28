-- ============================================================
-- Migration 024: Create restricted radha_app role
-- Radha AI Phase 2 — Tenant Isolation & Database Security
-- ============================================================

-- Create radha_app role with minimal privileges
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'radha_app') THEN
    CREATE ROLE radha_app WITH 
      LOGIN 
      PASSWORD 'radha_secure_app_pass_2026'
      NOSUPERUSER 
      NOCREATEDB 
      NOCREATEROLE 
      NOBYPASSRLS;
  ELSE
    ALTER ROLE radha_app WITH 
      LOGIN 
      PASSWORD 'radha_secure_app_pass_2026'
      NOSUPERUSER 
      NOCREATEDB 
      NOCREATEROLE 
      NOBYPASSRLS;
  END IF;
END
$$;

-- Grant database connection privileges
GRANT CONNECT ON DATABASE radha_ai TO radha_app;

-- Grant schema usage
GRANT USAGE ON SCHEMA public TO radha_app;

-- Grant DML privileges on all existing tables in public schema
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO radha_app;

-- Grant USAGE and SELECT privileges on all sequences
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO radha_app;

-- Configure default privileges for future tables and sequences
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO radha_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO radha_app;
