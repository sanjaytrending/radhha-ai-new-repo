import { db } from '@/lib/db/client';

export type ScheduledJobType = 'cron' | 'recurring' | 'one_time' | 'delayed' | 'calendar';
export type ScheduledJobStatus = 'active' | 'paused' | 'completed' | 'failed' | 'cancelled' | 'archived';

export interface ScheduledJob {
  id: string;
  hotel_id: string;
  name: string;
  description?: string;
  job_type: ScheduledJobType;
  status: ScheduledJobStatus;
  priority: number;
  cron_expression?: string;
  recurring_interval?: string;
  timezone: string;
  start_at?: string;
  end_at?: string;
  last_run_at?: string;
  next_run_at?: string;
  max_runs: number;
  run_count: number;
  max_retries: number;
  retry_delay_seconds: number;
  payload: Record<string, any>;
  config: Record<string, any>;
  tags: string[];
  created_at: string;
}

export async function createScheduledJob(params: {
  hotelId: string; name: string; description?: string; jobType: ScheduledJobType;
  priority?: number; cronExpression?: string; recurringInterval?: string;
  timezone?: string; startAt?: string; endAt?: string;
  maxRuns?: number; maxRetries?: number; retryDelaySeconds?: number;
  payload?: Record<string, any>; config?: Record<string, any>;
  tags?: string[]; createdBy?: string;
}): Promise<ScheduledJob> {
  const nextRunAt = calculateNextRun(params);
  const result = await db.tenantQuery<any>(
    params.hotelId,
    `INSERT INTO scheduled_jobs (hotel_id, name, description, job_type, priority, cron_expression, recurring_interval, timezone, start_at, end_at, next_run_at, max_runs, max_retries, retry_delay_seconds, payload, config, tags, created_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15::jsonb, $16::jsonb, $17, $18) RETURNING *`,
    [
      params.hotelId, params.name, params.description || null, params.jobType,
      params.priority ?? 5, params.cronExpression || null, params.recurringInterval || null,
      params.timezone || 'UTC', params.startAt || null, params.endAt || null,
      nextRunAt, params.maxRuns ?? 999999, params.maxRetries ?? 3,
      params.retryDelaySeconds ?? 60, JSON.stringify(params.payload || {}),
      JSON.stringify(params.config || {}), params.tags || [],
      params.createdBy || null,
    ]
  );
  return result.rows[0];
}

export async function getScheduledJobs(hotelId: string, opts?: { status?: string; jobType?: string }): Promise<ScheduledJob[]> {
  const conditions = ['hotel_id = $1'];
  const params: any[] = [hotelId];
  let idx = 2;
  if (opts?.status) { conditions.push(`status = $${idx++}`); params.push(opts.status); }
  if (opts?.jobType) { conditions.push(`job_type = $${idx++}`); params.push(opts.jobType); }
  const result = await db.tenantQuery<any>(hotelId, `SELECT * FROM scheduled_jobs WHERE ${conditions.join(' AND ')} ORDER BY priority DESC, created_at DESC`, params);
  return result.rows;
}

export async function getScheduledJobById(hotelId: string, id: string): Promise<ScheduledJob | null> {
  const result = await db.tenantQuery<any>(hotelId, 'SELECT * FROM scheduled_jobs WHERE id = $1', [id]);
  return result.rows[0] || null;
}

export async function updateScheduledJob(hotelId: string, id: string, updates: Partial<ScheduledJob>): Promise<void> {
  const sets: string[] = [];
  const params: any[] = [];
  let idx = 1;
  for (const [key, value] of Object.entries(updates)) {
    if (['id', 'hotel_id', 'created_at', 'created_by'].includes(key)) continue;
    sets.push(`${key} = $${idx++}`);
    params.push(value);
  }
  sets.push(`updated_at = NOW()`);
  params.push(id);
  await db.tenantQuery(hotelId, `UPDATE scheduled_jobs SET ${sets.join(', ')} WHERE id = $${idx}`, params);
}

export async function updateJobStatus(hotelId: string, id: string, status: ScheduledJobStatus): Promise<void> {
  await db.tenantQuery(hotelId, "UPDATE scheduled_jobs SET status = $1, updated_at = NOW() WHERE id = $2", [status, id]);
}

export async function getJobExecutions(hotelId: string, jobId: string, limit = 50): Promise<any[]> {
  const result = await db.tenantQuery<any>(hotelId, 'SELECT * FROM scheduled_job_executions WHERE job_id = $1 ORDER BY created_at DESC LIMIT $2', [jobId, limit]);
  return result.rows;
}

export async function recordJobExecution(params: {
  jobId: string; hotelId: string; status: string; attempt: number;
  maxAttempts: number; payload?: any; output?: any; error?: string;
}): Promise<void> {
  await db.tenantQuery(
    params.hotelId,
    `INSERT INTO scheduled_job_executions (job_id, hotel_id, status, attempt, max_attempts, payload, output, error_message, started_at, completed_at)
     VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7::jsonb, $8, NOW(), NOW())`,
    [
      params.jobId, params.hotelId, params.status, params.attempt,
      params.maxAttempts, JSON.stringify(params.payload || {}),
      JSON.stringify(params.output || {}), params.error || null,
    ]
  );
}

function calculateNextRun(job: any): string | null {
  if (job.jobType === 'one_time' && job.startAt) return job.startAt;
  if (job.jobType === 'delayed') {
    const delay = job.config?.delay_seconds || 60;
    return new Date(Date.now() + delay * 1000).toISOString();
  }
  if (['cron', 'recurring'].includes(job.jobType) && job.startAt) return job.startAt;
  return null;
}
