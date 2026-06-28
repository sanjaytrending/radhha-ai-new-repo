export async function register() {
  // Only validate on the server-side Node.js runtime boot
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const { validateEnvironment } = await import('@/lib/config/env-validation');
    validateEnvironment();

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
