-- ============================================================================
-- Migration 068: Register proactive_sweep background task
-- ============================================================================
-- Registers the proactive automation sweep (check-in reminders + abandoned
-- booking follow-ups) as a recurring background task. The worker's
-- runScheduledTasks() processes this task_id hourly and calls
-- runProactiveAutomationForAllHotels().

INSERT INTO scheduled_tasks (task_id, next_run_at)
VALUES ('proactive_sweep', CURRENT_TIMESTAMP + INTERVAL '1 minute')
ON CONFLICT (task_id) DO NOTHING;
