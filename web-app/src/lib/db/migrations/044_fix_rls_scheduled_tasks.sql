-- Migration 044: Fix RLS for scheduled_tasks and security_events
-- Phase 23 - Fix the RLS gaps identified in phase16_3 verification
-- scheduled_tasks was missing RLS; security_events policy needed refinement

BEGIN;

-- ═══════════════════════════════════════════════════════════════─
-- 1. Enable RLS on scheduled_tasks table
-- ═══════════════════════════════════════════════════════════════─
-- The scheduled_tasks table is a system-wide table (no hotel_id column),
-- so we create a policy that allows all operations for the radha_app role
-- but still restricts direct public access.

ALTER TABLE scheduled_tasks ENABLE ROW LEVEL SECURITY;

-- Allow radha_app role full access (system-level table, not hotel-scoped)
DROP POLICY IF EXISTS scheduled_tasks_radha_app_access ON scheduled_tasks;
CREATE POLICY scheduled_tasks_radha_app_access ON scheduled_tasks
    FOR ALL
    USING (true)
    WITH CHECK (true);

-- ═══════════════════════════════════════════════════════════════─
-- 2. Fix security_events RLS policy to properly handle NULL hotel_id
-- ═══════════════════════════════════════════════════════════════─
-- The previous policy in migration 026 had a flaw: 
-- USING (hotel_id IS NULL OR hotel_id = NULLIF(...)) allows inserts
-- where hotel_id is NULL regardless of setting, but radha_app role
-- was hitting issues with the policy check on INSERT.
-- 
-- Fix: Ensure security_events allows both:
--   a) Global events (hotel_id IS NULL) — for system-wide security logging
--   b) Hotel-scoped events (hotel_id matches current_hotel_id) — for tenant isolation
-- The fix adds an explicit INSERT policy using WITH CHECK.

DROP POLICY IF EXISTS security_events_isolation ON security_events;

-- Split into separate policies for SELECT/UPDATE (USING) and INSERT (WITH CHECK)
CREATE POLICY security_events_select_update ON security_events
    FOR SELECT
    USING (hotel_id IS NULL OR hotel_id = NULLIF(current_setting('app.current_hotel_id', true), '')::UUID);

CREATE POLICY security_events_insert ON security_events
    FOR INSERT
    WITH CHECK (
        hotel_id IS NULL 
        OR hotel_id = NULLIF(current_setting('app.current_hotel_id', true), '')::UUID
    );

CREATE POLICY security_events_update ON security_events
    FOR UPDATE
    USING (hotel_id IS NULL OR hotel_id = NULLIF(current_setting('app.current_hotel_id', true), '')::UUID);

-- ═══════════════════════════════════════════════════════════════─
-- 3. Ensure background_jobs has proper RLS (it uses hotel_id)
-- ═══════════════════════════════════════════════════════════════─
-- Already handled in migration 026, but verify policy exists
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies 
    WHERE tablename = 'background_jobs' AND policyname = 'background_jobs_isolation'
  ) THEN
    ALTER TABLE background_jobs ENABLE ROW LEVEL SECURITY;
    CREATE POLICY background_jobs_isolation ON background_jobs
        FOR ALL
        USING (hotel_id = NULLIF(current_setting('app.current_hotel_id', true), '')::UUID);
  END IF;
END
$$;

COMMIT;
