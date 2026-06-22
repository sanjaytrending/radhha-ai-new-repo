-- ============================================================
-- Migration 021: Production Role Verification
-- Radha AI Phase 15.1 — Security Hardening
-- ============================================================

-- Assert that the radha_app restricted login role exists in PostgreSQL
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'radha_app') THEN
    RAISE EXCEPTION 'Critical Security Error: The restricted application role "radha_app" is not registered. Please run migration 020 first.';
  END IF;
END
$$;
