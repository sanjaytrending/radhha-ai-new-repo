import { NextRequest, NextResponse } from 'next/server';
import { runProactiveAutomationForAllHotels } from '@/lib/automation/proactive-triggers';
import { processDueScheduledJobs } from '@/lib/automation/scheduled-jobs-worker';
import { processScheduledCampaigns } from '@/lib/campaigns';
import { runScheduledTasks, processPendingJobs } from '@/lib/jobs/worker';

export const dynamic = 'force-dynamic';

/**
 * Drives background automation on serverless hosts (e.g. Vercel) where the
 * in-process scheduler (startScheduler in instrumentation.ts) does not survive
 * between invocations. Triggered by the Vercel cron in vercel.json. Vercel
 * attaches `Authorization: Bearer <CRON_SECRET>` to cron requests when
 * CRON_SECRET is configured, so we require it.
 */
import crypto from 'crypto';

function isAuthorized(req: NextRequest): boolean {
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

export async function GET(req: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret || cronSecret.length < 32) {
    return NextResponse.json({ error: 'Cron service unconfigured or insecure secret key' }, { status: 503 });
  }
  if (!isAuthorized(req)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const results: Record<string, string> = {};
  try {
    await runScheduledTasks().catch((e) => { results.scheduledTasks = `error: ${e.message}`; });
    await runProactiveAutomationForAllHotels().catch((e) => { results.proactive = `error: ${e.message}`; });
    await processDueScheduledJobs().catch((e) => { results.dueJobs = `error: ${e.message}`; });
    await processScheduledCampaigns().catch((e) => { results.campaigns = `error: ${e.message}`; });

    // Drain background jobs (report generation, media processing, voice
    // transcription, email) so they complete on serverless. The in-process
    // worker handles these on stateful hosts; on Vercel only this cron does.
    // Bounded to 30 iterations so the request stays within function limits.
    let drained = 0;
    for (let i = 0; i < 30; i++) {
      try {
        const processed = await processPendingJobs();
        if (!processed) break;
        drained++;
      } catch (e: any) {
        results.pendingJobs = `error: ${e.message}`;
        break;
      }
    }
    results.pendingJobs = `drained ${drained} iteration(s)`;

    return NextResponse.json({ ok: true, results });
  } catch (e: any) {
    return NextResponse.json({ error: e.message, results }, { status: 500 });
  }
}
