export async function register() {
  // Initialize Sentry on both runtimes (inert unless SENTRY_DSN is set)
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    await import('../sentry.server.config');
  }
  if (process.env.NEXT_RUNTIME === 'edge') {
    await import('../sentry.edge.config');
  }

  // Only validate on the server-side Node.js runtime boot
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const { validateEnvironment } = await import('@/lib/config/env-validation');
    validateEnvironment();

    // Recover stuck knowledge documents from previous crash/restart (non-blocking)
    setTimeout(async () => {
      try {
        const { recoverStuckDocuments } = await import('@/lib/rag/services/ingestion');
        await recoverStuckDocuments(30);
      } catch (err) {
        console.warn('[Startup] Stuck document recovery skipped:', err);
      }
    }, 5000); // Delay 5s to let DB pool initialize

    // Ensure redundant conversation queue table exists and start the background
    // scheduler so proactive automations (check-in reminders, abandoned booking
    // follow-ups) and due scheduled jobs are processed. (non-blocking)
    setTimeout(async () => {
      try {
        const { ensureConversationQueueTable } = await import('@/lib/redis/conversation-queue');
        await ensureConversationQueueTable();
      } catch (err) {
        console.warn('[Startup] Conversation queue table ensure skipped:', err);
      }
      try {
        // The in-process scheduler drives proactive automations, due scheduled
        // jobs, report generation and stuck-job recovery. It is intended for
        // stateful hosts (Docker / Railway). On Vercel (serverless) it does not
        // survive between invocations — there the /api/cron/automation route
        // (triggered by vercel.json crons) is the driver. Disable here with
        // ENABLE_BACKGROUND_SCHEDULER=false if you run multiple replicas and
        // prefer the cron/Trigger.dev path exclusively.
        if (process.env.ENABLE_BACKGROUND_SCHEDULER !== 'false') {
          const { startScheduler } = await import('@/lib/jobs/worker');
          startScheduler();
        }
      } catch (err) {
        console.warn('[Startup] Background scheduler start skipped:', err);
      }
    }, 6000); // Delay 6s to let DB pool + Redis initialize

    // Register process shutdown listeners
    const { closePools } = await import('@/lib/db/client');
    const { closeRedis } = await import('@/lib/redis/client');
    const { stopScheduler } = await import('@/lib/jobs/worker');

    let isShuttingDown = false;
    const shutdown = async (signal: string) => {
      if (isShuttingDown) return;
      isShuttingDown = true;
      console.log(`[Next.js Server] Received ${signal}. Starting graceful shutdown...`);

      try {
        // Stop background scheduler first
        stopScheduler();

        // Close Redis client
        await closeRedis();

        // Close PG connection pools
        await closePools();

        console.log('[Next.js Server] Graceful shutdown completed.');
        process.exit(0);
      } catch (err) {
        console.error('[Next.js Server] Error during graceful shutdown:', err);
        process.exit(1);
      }
    };

    process.on('SIGINT', () => shutdown('SIGINT'));
    process.on('SIGTERM', () => shutdown('SIGTERM'));
  }
}
