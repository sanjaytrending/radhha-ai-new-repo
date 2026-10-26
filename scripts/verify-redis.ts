import Redis from 'ioredis';

/**
 * Verification Script for Redis Cache & Queue Integration
 * Usage: npx tsx scripts/verify-redis.ts
 */
async function verifyRedis() {
  console.log('\n=============================================================');
  console.log('            VERIFYING REDIS CONNECTION & COMMANDS           ');
  console.log('=============================================================\n');

  const redisUrl = process.env.REDIS_URL || 'redis://127.0.0.1:6379';
  console.log(`[Config Check] Connecting to Redis URL: ${redisUrl.replace(/:[^:@]+@/, ':****@')}`);

  const redis = new Redis(redisUrl, {
    maxRetriesPerRequest: 1,
    connectTimeout: 3000,
    lazyConnect: false,
  });

  try {
    console.log('[Check 1/3] Ping test...');
    const pingRes = await redis.ping();
    if (pingRes !== 'PONG') {
      throw new Error(`Unexpected PING response: ${pingRes}`);
    }
    console.log('[Check 1/3 PASS] PING returned PONG.');

    console.log('[Check 2/3] SET/GET key-value test...');
    const testKey = `jjnexus:verify:${Date.now()}`;
    const testValue = `test-value-${Math.random()}`;
    await redis.set(testKey, testValue, 'EX', 10);
    const retrieved = await redis.get(testKey);
    if (retrieved !== testValue) {
      throw new Error(`Retrieved value mismatch: expected "${testValue}", got "${retrieved}"`);
    }
    console.log('[Check 2/3 PASS] Key write and read verified.');

    console.log('[Check 3/3] Cleanup and delete key...');
    await redis.del(testKey);
    console.log('[Check 3/3 PASS] Temporary verification key cleaned up.');

    await redis.quit();
    console.log('\n\x1b[32m[PASS] REDIS INTEGRATION VERIFIED SUCCESSFULLY.\x1b[0m\n');
  } catch (err: any) {
    console.error(`\n\x1b[31m[FAIL] Redis verification failed: ${err.message}\x1b[0m\n`);
    redis.disconnect();
    process.exit(1);
  }
}

verifyRedis().catch((err) => {
  console.error('[Verification Script Error]:', err);
  process.exit(1);
});
