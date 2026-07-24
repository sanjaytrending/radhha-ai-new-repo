import { db } from '@/lib/db/client';
import { getChildLogger } from '@/lib/logger';
import { executeProactiveAutomation } from './proactive-triggers';

const logger = getChildLogger('scheduled-jobs-worker');

/**
 * Scheduled Jobs Worker
 * ---------------------
 * Processes due rows from the `scheduled_jobs` table (created via
 * createScheduledJob / scheduler.ts). This is the MISSING EXECUTOR that the
 * automation platform lacked: jobs were persisted but never run.
 *
 * Proactive automations (check-in reminders, abandoned booking follow-ups)
 * schedule one_time jobs here; this worker picks them up when next_run_at
 * is due and dispatches them to the appropriate handler.
 */

const BATCH_SIZE = 20;

/**
 * Fetches and executes all currently-due scheduled jobs (bounded batch).
 * Safe to call from the background scheduler loop.
 */
export async function processDueScheduledJobs(): Promise<number> {
  const client = await db.getClient();
  let processed = 0;

  try {
    await client.query('BEGIN');

    const res = await client.query(
      'SELECT * FROM fetch_next_scheduled_job() LIMIT $1',
      [BATCH_SIZE]
    );

    if (res.rowCount === 0) {
      await client.query('COMMIT');
      return 0;
    }

    for (const job of res.rows) {
      const hotelId = job.hotel_id;
      // Set tenant context so downstream tenantQuery calls enforce RLS correctly.
      await client.query("SELECT set_config('app.current_hotel_id', $1, true)", [hotelId]);

      // Mark as running
      await client.query(
        "UPDATE scheduled_jobs SET status = 'running', last_run_at = NOW(), run_count = run_count + 1, updated_at = NOW() WHERE id = $1",
        [job.id]
      );

      let success = false;
      let errorMessage = '';
      try {
        await dispatchScheduledJob(hotelId, job);
        success = true;
      } catch (err: any) {
        errorMessage = err?.message || String(err);
        logger.error({ err, jobId: job.id, hotelId, type: job.payload?.type }, 'Scheduled job execution failed');
      }

      if (success) {
        // one_time jobs are done; recurring/cron reschedule via calculateNextRun
        if (job.job_type === 'one_time') {
          await client.query(
            "UPDATE scheduled_jobs SET status = 'completed', updated_at = NOW() WHERE id = $1",
            [job.id]
          );
        } else {
          const next = computeNextRun(job);
          await client.query(
            'UPDATE scheduled_jobs SET status = $1, next_run_at = $2, updated_at = NOW() WHERE id = $3',
            [next ? 'active' : 'completed', next || new Date().toISOString(), job.id]
          );
        }
      } else {
        const isFinal = job.run_count >= job.max_runs;
        if (isFinal) {
          await client.query(
            "UPDATE scheduled_jobs SET status = 'failed', error_message = $1, updated_at = NOW() WHERE id = $2",
            [errorMessage, job.id]
          );
        } else {
          // Exponential backoff retry
          const delaySec = (job.retry_delay_seconds || 60) * Math.pow(2, job.run_count - 1);
          const nextRetry = new Date(Date.now() + delaySec * 1000).toISOString();
          await client.query(
            "UPDATE scheduled_jobs SET status = 'active', next_run_at = $1, error_message = $2, updated_at = NOW() WHERE id = $3",
            [nextRetry, errorMessage, job.id]
          );
        }
      }
      processed++;
    }

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    logger.error({ err }, 'processDueScheduledJobs transaction failed');
  } finally {
    client.release();
  }

  if (processed > 0) {
    logger.info({ processed }, 'Scheduled jobs processed');
  }
  return processed;
}

/**
 * Routes a scheduled job payload to its handler.
 */
async function dispatchScheduledJob(hotelId: string, job: any): Promise<void> {
  const payload = typeof job.payload === 'string' ? JSON.parse(job.payload) : (job.payload || {});
  const type = payload.type;

  switch (type) {
    case 'check_in_reminder':
    case 'abandoned_booking_followup':
      await executeProactiveAutomation(hotelId, payload);
      break;

    default:
      // Unknown payload type — log and complete so it doesn't retry forever.
      logger.warn({ hotelId, jobId: job.id, type }, 'No handler for scheduled job payload type');
      throw new Error(`No handler registered for scheduled job type: ${type}`);
  }
}

/**
 * Computes the next run timestamp for recurring/cron jobs.
 * Mirrors calculateNextRun from scheduler.ts for runtime use.
 */
function computeNextRun(job: any): string | null {
  try {
    if (job.job_type === 'one_time') return null;
    if (job.job_type === 'delayed') {
      const delay = job.config?.delay_seconds || 60;
      return new Date(Date.now() + delay * 1000).toISOString();
    }
    if (job.recurring_interval) {
      const ms = parseInterval(job.recurring_interval);
      if (ms) return new Date(Date.now() + ms).toISOString();
    }
    if (job.cron_expression) {
      // Cron resolution requires a parser; fall back to hourly if unavailable.
      return new Date(Date.now() + 3600 * 1000).toISOString();
    }
  } catch {
    return null;
  }
  return null;
}

function parseInterval(interval: string): number | null {
  const match = /^(\d+)\s*(second|minute|hour|day|week)s?$/i.exec(interval.trim());
  if (!match) return null;
  const value = parseInt(match[1], 10);
  const unit = match[2].toLowerCase();
  const multipliers: Record<string, number> = {
    second: 1000,
    minute: 60 * 1000,
    hour: 60 * 60 * 1000,
    day: 24 * 60 * 60 * 1000,
    week: 7 * 24 * 60 * 60 * 1000,
  };
  return value * (multipliers[unit] || 0);
}
