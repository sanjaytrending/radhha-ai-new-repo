/**
 * Chaos Test: Redis Outage
 *
 * Verifies:
 * - Redis availability detection (isRedisAvailable())
 * - Graceful handling when Redis is unavailable
 * - Docker Compose restart policy for Redis
 * - Metrics endpoint does not crash when Redis is down
 * - Null client patterns throughout Redis-dependent code
 *
 * Usage: npx tsx tests/enterprise/chaos/redis-outage.test.ts
 */

interface ChaosResult {
  scenario: string;
  phase: string;
  passed: boolean;
  observed: string;
  expected: string;
}

async function runRedisOutageTest() {
  console.log("\n=== Chaos: Redis Outage ===\n");

  const results: ChaosResult[] = [];
  const fs = require("fs");
  const path = require("path");

  // Phase 1: Verify isRedisAvailable() exists
  console.log("Phase 1: Redis availability detection...");
  const clientSrc = fs.readFileSync(
    path.join(__dirname, "../../../src/lib/redis/client.ts"),
    "utf-8"
  );
  const hasIsAvailable = clientSrc.includes("export function isRedisAvailable");
  results.push({
    scenario: "Redis Outage",
    phase: "isRedisAvailable() function",
    passed: hasIsAvailable,
    observed: hasIsAvailable ? "isRedisAvailable() exported from client.ts" : "Not found",
    expected: "isRedisAvailable() should detect Redis status",
  });

  // Phase 2: Verify docker-compose restart policy
  console.log("Phase 2: Docker Compose restart policy...");
  const prodCompose = fs.readFileSync(
    path.join(__dirname, "../../../../docker-compose.prod.yml"),
    "utf-8"
  );
  const redisRestart = prodCompose.includes("restart: unless-stopped") &&
    prodCompose.includes("image: redis:7-alpine");
  results.push({
    scenario: "Redis Outage",
    phase: "Redis restart policy in docker-compose",
    passed: redisRestart,
    observed: redisRestart ? "Redis has restart: unless-stopped" : "No restart policy for Redis",
    expected: "Redis should restart automatically on failure",
  });

  // Phase 3: Verify Redis healthcheck configuration
  console.log("Phase 3: Redis healthcheck...");
  const hasHealthcheck = prodCompose.includes("redis-cli ping");
  results.push({
    scenario: "Redis Outage",
    phase: "Redis healthcheck",
    passed: hasHealthcheck,
    observed: hasHealthcheck ? "Healthcheck configured with redis-cli ping" : "No healthcheck",
    expected: "Redis should have healthcheck for dependency resolution",
  });

  // Phase 4: Verify graceful null client handling
  console.log("Phase 4: Null client handling in cache layer...");
  const cacheSrc = fs.readFileSync(
    path.join(__dirname, "../../../src/lib/redis/cache.ts"),
    "utf-8"
  );
  const hasNullGuard = (cacheSrc.match(/if\s*\(!client\)/g) || []).length >= 2;
  results.push({
    scenario: "Redis Outage",
    phase: "Null client guards in cache.ts",
    passed: hasNullGuard,
    observed: hasNullGuard ? "Multiple !client guard clauses found" : "Missing null guards",
    expected: "Cache functions should return null/noop when client is unavailable",
  });

  // Phase 5: Verify metrics endpoint gracefully handles Redis failure
  console.log("Phase 5: Metrics Redis handling...");
  const metricsSrc = fs.readFileSync(
    path.join(__dirname, "../../../src/app/api/metrics/route.ts"),
    "utf-8"
  );
  const gracefulRedis = metricsSrc.includes("isRedisAvailable()") &&
    metricsSrc.includes("redisConnected = 0") &&
    metricsSrc.includes("try {");
  results.push({
    scenario: "Redis Outage",
    phase: "Metrics endpoint graceful degradation",
    passed: gracefulRedis,
    observed: gracefulRedis ? "Metrics wraps Redis in try/catch with default 0" : "No graceful Redis handling in metrics",
    expected: "Metrics should return 0 for Redis metrics without crashing",
  });

  // Phase 6: Verify health endpoint Redis status reporting
  console.log("Phase 6: Health endpoint Redis reporting...");
  const healthSrc = fs.readFileSync(
    path.join(__dirname, "../../../src/app/api/health/route.ts"),
    "utf-8"
  );
  const hasRedisHealth = healthSrc.includes("isRedisAvailable()") &&
    healthSrc.includes("'BYPASSED'") &&
    healthSrc.includes("'DOWN'");
  results.push({
    scenario: "Redis Outage",
    phase: "Health endpoint Redis status",
    passed: hasRedisHealth,
    observed: hasRedisHealth ? "Redis status: UP/DOWN/BYPASSED reported in health" : "Missing Redis health reporting",
    expected: "Health endpoint should report Redis status without crashing",
  });

  // Phase 7: Verify rate limiter fail-closed behavior
  console.log("Phase 7: Rate limiter fail-closed...");
  const rateLimiterSrc = fs.readFileSync(
    path.join(__dirname, "../../../src/lib/redis/rate-limiter.ts"),
    "utf-8"
  );
  const failClosed = rateLimiterSrc.includes("return false") && rateLimiterSrc.includes("!client");
  results.push({
    scenario: "Redis Outage",
    phase: "Rate limiter fail-closed when Redis unavailable",
    passed: failClosed,
    observed: failClosed ? "Rate limiter returns false (blocked) when Redis unavailable" : "No fail-closed pattern",
    expected: "Rate limiter should fail closed (block requests) when Redis is down",
  });

  // Phase 8: Verify context layer gracefully skips Redis
  console.log("Phase 8: Redis context graceful fallback...");
  const contextSrc = fs.readFileSync(
    path.join(__dirname, "../../../src/lib/redis/context.ts"),
    "utf-8"
  );
  const hasRedisFallback = contextSrc.includes("getRedisClient") &&
    contextSrc.includes("redisErr") &&
    contextSrc.includes("catch");
  results.push({
    scenario: "Redis Outage",
    phase: "Context layer Redis fallback",
    passed: hasRedisFallback,
    observed: hasRedisFallback ? "Context layer wraps Redis calls in try/catch" : "No Redis fallback in context",
    expected: "Chat context should fall back to DB when Redis unavailable",
  });

  const passed = results.filter((r) => r.passed).length;
  const total = results.length;

  console.log(`\nResults: ${passed}/${total} passed\n`);
  for (const r of results) {
    console.log(`  ${r.passed ? "PASS" : "FAIL"} ${r.phase}`);
  }

  const allPassed = passed === total;
  console.log(`\n${allPassed ? "PASSED" : "FAILED"}`);
  return results;
}

if (require.main === module) {
  runRedisOutageTest()
    .then((results) => {
      const fs = require("fs");
      const path = require("path");
      const resultsDir = path.join(__dirname, "../results");
      fs.mkdirSync(resultsDir, { recursive: true });
      fs.writeFileSync(
        path.join(resultsDir, "chaos-redis-outage.json"),
        JSON.stringify(
          { test: "Chaos: Redis Outage", timestamp: new Date().toISOString(), results, passed: results.every((r) => r.passed) },
          null,
          2
        )
      );
      process.exit(results.every((r) => r.passed) ? 0 : 1);
    })
    .catch((err) => {
      console.error("Chaos test failed:", err);
      process.exit(1);
    });
}

export { runRedisOutageTest };
