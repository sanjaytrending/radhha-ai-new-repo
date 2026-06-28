-- Migration 030: Create scheduled_tasks table
-- 
-- Purpose: Moves the scheduled_tasks table creation from runtime application code
--          (lib/jobs/worker.ts initializeSchedulerTable) into a proper DB migration.
--          This ensures the table exists before the application starts, and schema changes
--          are versioned and auditable.
--
-- Previously: CREATE TABLE IF NOT EXISTS was called inside initializeSchedulerTable()
--             on every app startup — an anti-pattern that masks schema drift.
--
-- This migration is idempotent (IF NOT EXISTS).

BEGIN;

CREATE TABLE IF NOT EXISTS scheduled_tasks (
  task_id       VARCHAR(100) PRIMARY KEY,
  last_run_at   TIMESTAMP WITH TIME ZONE,
  next_run_at   TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
);

-- Insert default task rows (idempotent)
INSERT INTO scheduled_tasks (task_id, next_run_at)
VALUES
  ('check_daily_reports', CURRENT_TIMESTAMP),
  ('recover_stuck_jobs', CURRENT_TIMESTAMP)
ON CONFLICT (task_id) DO NOTHING;

COMMENT ON TABLE scheduled_tasks IS
  'Persistent cron schedule registry for background task orchestration. '
  'Each row tracks the last execution time and next scheduled run for a named task.';

COMMIT;
