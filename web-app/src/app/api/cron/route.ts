/**
 * /api/cron — Serverless-safe background job trigger.
 *
 * Why this exists:
 *   The setInterval scheduler in lib/jobs/worker.ts does NOT persist across
 *   Vercel/serverless cold starts. This endpoint is designed to be called by
 *   an external cron scheduler (Vercel Cron, Railway, etc.) every minute.
 *
 * Security:
 *   Protected by x-internal-secret header — same mechanism used for all
 *   internal inter-service calls in this codebase.
 *
 * Vercel Cron setup (vercel.json):
 *   {
 *     "crons": [{ "path": "/api/cron", "schedule": "* * * * *" }]
 *   }
 */

import { NextResponse } from 'next/server';
import { processPendingJobs, recoverStuckJobs } from '@/lib/jobs/worker';
import { getChildLogger } from '@/lib/logger';

const logger = getChildLogger('cron');

export async function GET(req: Request) {
  // 1. Verify x-internal-secret to block external invocation
  const secret = req.headers.get('x-internal-secret') || req.headers.get('authorization');
  const expected = process.env.INTERNAL_API_SECRET;

  // Also allow Vercel Cron's built-in Authorization header: Bearer <CRON_SECRET>
  const cronSecret = process.env.CRON_SECRET;
  const authHeader = req.headers.get('authorization') || '';
  const isCronAuth = cronSecret && authHeader === `Bearer ${cronSecret}`;
  const isInternalAuth = expected && secret === expected;

  if (!isCronAuth && !isInternalAuth) {
    logger.warn('[Cron] Unauthorized cron trigger attempt blocked');
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const startTime = Date.now();
  logger.info('[Cron] Starting scheduled task run');

  try {
    // 2. Recover any jobs stuck in 'processing' state for > 15 minutes
    await recoverStuckJobs();

    // 3. Process up to one pending background job per invocation.
    //    processPendingJobs() is self-recursive — it will chain-process until the queue is empty.
    await processPendingJobs();

    const duration = Date.now() - startTime;
    logger.info({ duration }, '[Cron] Scheduled task run complete');

    return NextResponse.json({
      success: true,
      duration_ms: duration,
      timestamp: new Date().toISOString(),
    });
  } catch (err: any) {
    logger.error({ err }, '[Cron] Scheduled task run failed');
    return NextResponse.json(
      { error: err.message || 'Cron execution failed' },
      { status: 500 }
    );
  }
}

// Vercel Cron jobs hit via GET only — mark route as dynamic
export const dynamic = 'force-dynamic';
