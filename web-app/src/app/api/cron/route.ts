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
import crypto from 'crypto';
import { processPendingJobs, recoverStuckJobs } from '@/lib/jobs/worker';
import { getChildLogger } from '@/lib/logger';

const logger = getChildLogger('cron');

/**
 * Constant-time string comparison to prevent timing side-channels on
 * secret validation.  Returns false when either operand is empty/null.
 */
function isAuthorized(req: Request): boolean {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret || cronSecret.length < 32) return false;
  const auth = req.headers.get('authorization');
  if (!auth) return false;
  const expected = `Bearer ${cronSecret}`;
  const authBuf = Buffer.from(auth);
  const expectedBuf = Buffer.from(expected);
  if (authBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(authBuf, expectedBuf);
}

export async function GET(req: Request) {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret || cronSecret.length < 32) {
    logger.error('[Cron] CRITICAL: CRON_SECRET is unconfigured or under 32 characters.');
    return NextResponse.json(
      { error: 'Cron service unconfigured or insecure secret key' },
      { status: 503 }
    );
  }

  if (!isAuthorized(req)) {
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
