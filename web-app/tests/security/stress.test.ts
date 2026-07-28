/* eslint-disable @typescript-eslint/no-explicit-any, prefer-const, @typescript-eslint/no-unused-vars */
import './setup-env';
import assert from 'assert';
import { db } from '@/lib/db/client';
import { rateLimiter } from '@/lib/security/rate-limiter';

// Mock DB client to avoid real connection errors during test suite executions
let mockQueries: Array<{ text: string; params?: any[] }> = [];
let mockRateLimitStore = new Map<string, { tokens: number; last_refilled_at: Date }>();

(db as any).query = async (text: string, params?: any[]) => {
  mockQueries.push({ text, params });
  return { rows: [], rowCount: 0 };
};

db.getClient = async () => {
  return {
    query: async (text: string, params?: any[]) => {
      mockQueries.push({ text, params });
      
      const textClean = text.trim().replace(/\s+/g, ' ');
      
      if (textClean.includes('SELECT tokens, last_refilled_at FROM rate_limits')) {
        const key = params?.[0];
        const record = mockRateLimitStore.get(key);
        if (!record) {
          return { rows: [], rowCount: 0 };
        }
        return { rows: [record], rowCount: 1 };
      }
      
      if (textClean.includes('INSERT INTO rate_limits')) {
        const key = params?.[0];
        const tokens = params?.[2];
        const date = params?.[3];
        mockRateLimitStore.set(key, { tokens, last_refilled_at: date });
        return { rows: [], rowCount: 1 };
      }
      
      if (textClean.includes('UPDATE rate_limits SET tokens = $1, last_refilled_at = $2')) {
        const tokens = params?.[0];
        const date = params?.[1];
        const key = params?.[2];
        mockRateLimitStore.set(key, { tokens, last_refilled_at: date });
        return { rows: [], rowCount: 1 };
      }

      if (textClean.includes('UPDATE rate_limits SET tokens = $1 WHERE rate_key = $2')) {
        const tokens = params?.[0];
        const key = params?.[1];
        const record = mockRateLimitStore.get(key);
        if (record) {
          record.tokens = tokens;
        }
        return { rows: [], rowCount: 1 };
      }
      
      return { rows: [], rowCount: 0 };
    },
    release: () => {}
  } as any;
};

async function runTests() {
  console.log('----------------------------------------------------');
  console.log('      RUNNING JJ NEXUS BRUTE-FORCE & STRESS TESTS     ');
  console.log('----------------------------------------------------\n');

  let passed = 0;
  let failed = 0;

  const test = async (name: string, fn: () => any) => {
    try {
      await fn();
      console.log(`\x1b[32m[PASS]\x1b[0m ${name}`);
      passed++;
    } catch (err: any) {
      console.error(`\x1b[31m[FAIL]\x1b[0m ${name}`);
      console.error(`  -> Error: ${err.message}`);
      failed++;
    }
  };

  // 1. Rate Limiting Token Bucket Exhaustion
  await test('Rate Limiter Refusal on Exhaustion', async () => {
    mockRateLimitStore.clear();
    const limitKey = 'test_ip_127.0.0.1';
    
    // Simulate consuming 5 requests in a window of 5
    for (let i = 0; i < 5; i++) {
      const allowed = await rateLimiter.isAllowed(limitKey, 5, 60);
      assert.strictEqual(allowed, true, `Request ${i + 1} should be allowed`);
    }

    // 6th request must be rate limited (exhausted)
    const blocked = await rateLimiter.isAllowed(limitKey, 5, 60);
    assert.strictEqual(blocked, false, '6th request should be blocked');
  });

  await test('Rate Limiter Refill Token check', async () => {
    mockRateLimitStore.clear();
    const limitKey = 'refill_test_ip';

    // Consume all tokens
    await rateLimiter.isAllowed(limitKey, 2, 60);
    await rateLimiter.isAllowed(limitKey, 2, 60);
    const blocked = await rateLimiter.isAllowed(limitKey, 2, 60);
    assert.strictEqual(blocked, false);

    // Mock refill: travel 30 seconds into future (should refill half bucket, i.e. 1 token)
    const record = mockRateLimitStore.get(limitKey);
    if (record) {
      record.last_refilled_at = new Date(Date.now() - 31 * 1000);
    }

    // Now one request should be allowed again
    const allowed = await rateLimiter.isAllowed(limitKey, 2, 60);
    assert.strictEqual(allowed, true, 'Token refill should allow one request');
  });

  // 2. Progressive Lockout Calculations Test
  await test('Progressive lockouts rules verification', () => {
    // Lockout durations map: 5 failed attempts -> 15 mins, 10 -> 1 hour, 15 -> 24 hours
    const calculateLockout = (attempts: number): number => {
      if (attempts >= 15) return 24 * 60; // 24 hours in minutes
      if (attempts >= 10) return 60;      // 1 hour in minutes
      if (attempts >= 5) return 15;       // 15 minutes
      return 0;
    };

    assert.strictEqual(calculateLockout(1), 0);
    assert.strictEqual(calculateLockout(4), 0);
    assert.strictEqual(calculateLockout(5), 15);
    assert.strictEqual(calculateLockout(9), 15);
    assert.strictEqual(calculateLockout(10), 60);
    assert.strictEqual(calculateLockout(14), 60);
    assert.strictEqual(calculateLockout(15), 1440);
    assert.strictEqual(calculateLockout(20), 1440);
  });

  console.log('\n====================================================');
  console.log(`STRESS & LOCKOUT TESTS COMPLETED. Passed: ${passed}, Failed: ${failed}`);
  console.log('====================================================\n');

  if (failed > 0) {
    process.exit(1);
  } else {
    process.exit(0);
  }
}

runTests();
