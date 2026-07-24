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
function timingSafeCompare(a: string | null | undefined, b: string | null | undefined): boolean {
  if (!a || !b || a.length === 0 || b.length === 0) return false;
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export async function GET(req: Request) {
  // ── FAIL-CLOSED: At least one authentication secret MUST be configured ──
  // If neither INTERNAL_API_SECRET nor CRON_SECRET is set (non-empty),
  // refuse to execute — never silently allow unauthenticated invocation.
  const expected = process.env.INTERNAL_API_SECRET || '';
  const cronSecret = process.env.CRON_SECRET || '';

  if (expected.length === 0 && cronSecret.length === 0) {
    logger.error('[Cron] CRITICAL: Neither INTERNAL_API_SECRET nor CRON_SECRET is configured. Refusing to execute.');
    return NextResponse.json(
      { error: 'Server misconfiguration: cron authentication secrets missing' },
      { status: 500 }
    );
  }

  // 1. Verify credentials using constant-time comparison
  const internalHeader = req.headers.get('x-internal-secret') || '';
  const authHeader = req.headers.get('authorization') || '';

  const isCronAuth = cronSecret.length > 0 && timingSafeCompare(authHeader, `Bearer ${cronSecret}`);
  const isInternalAuth = expected.length > 0 && timingSafeCompare(internalHeader, expected);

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
