-- ============================================================================
-- Migration 069: Register loyalty_expire + housekeeping_turnover background tasks
-- ============================================================================
-- Registers two recurring background tasks processed by the worker's
-- runScheduledTasks():
--   * loyalty_expire        — daily: expires stale loyalty point balances
--                             (processExpiringPoints per hotel).
--   * housekeeping_turnover — daily: creates cleaning tasks for rooms with a
--                             checkout today (sweepHousekeepingTurnover per hotel).
-- Both are idempotent and safe to run repeatedly. Next-run cadence (24h) is
-- managed by the worker after each execution.

INSERT INTO scheduled_tasks (task_id, next_run_at)
VALUES
  ('loyalty_expire', CURRENT_TIMESTAMP + INTERVAL '5 minutes'),
  ('housekeeping_turnover', CURRENT_TIMESTAMP + INTERVAL '5 minutes')
ON CONFLICT (task_id) DO NOTHING;
