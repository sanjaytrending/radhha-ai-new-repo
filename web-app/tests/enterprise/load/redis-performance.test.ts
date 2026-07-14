/**
 * Load Test: Redis Performance
 *
 * Measures:
 * - Read throughput
 * - Write throughput
 * - Pipeline efficiency
 * - Connection stability under load
 *
 * Usage: npx tsx tests/enterprise/load/redis-performance.test.ts
 */

import { getRedisClient, isRedisAvailable } from "@/lib/redis/client";

interface RedisLoadResult {
  test: string;
  operations: number;
  throughputOps: number;
  avgLatencyMs: number;
  p95LatencyMs: number;
  errors: number;
  passed: boolean;
}

async function runRedisLoadTest() {
  console.log("\n=== Load Test: Redis Performance ===\n");

  const redis = getRedisClient();
  if (!redis || !isRedisAvailable()) {
    console.log("SKIP: Redis not available");
    return [];
  }

  const scenarios = [
    { name: "SET (1000)", ops: 1000, type: "set" as const },
    { name: "GET (1000)", ops: 1000, type: "get" as const },
    { name: "PIPELINE (1000)", ops: 1000, type: "pipeline" as const },
  ];

  const results: RedisLoadResult[] = [];

  for (const scenario of scenarios) {
    console.log(`Testing: ${scenario.name}...`);
    const latencies: number[] = [];
    let errors = 0;

    const startTime = Date.now();

    if (scenario.type === "pipeline") {
      const pipeline = redis.pipeline();
      for (let i = 0; i < scenario.ops; i++) {
        pipeline.set(`loadtest:${i}`, `value:${i}`);
      }
      const pipeStart = Date.now();
      try {
        await pipeline.exec();
        latencies.push(Date.now() - pipeStart);
      } catch {
        errors += scenario.ops;
      }
    } else {
      for (let i = 0; i < scenario.ops; i++) {
        const opStart = Date.now();
        try {
          if (scenario.type === "set") {
            await redis.set(`loadtest:${i}`, `value:${i}`, { EX: 60 });
          } else {
            await redis.get(`loadtest:${i}`);
          }
          latencies.push(Date.now() - opStart);
        } catch {
          errors++;
        }
      }
    }

    const elapsed = (Date.now() - startTime) / 1000;
    latencies.sort((a, b) => a - b);

    const result: RedisLoadResult = {
      test: scenario.name,
      operations: scenario.ops,
      throughputOps: Math.round(scenario.ops / elapsed),
      avgLatencyMs:
        latencies.length > 0
          ? latencies.reduce((a, b) => a + b, 0) / latencies.length
          : 0,
      p95LatencyMs:
        latencies.length > 0
          ? latencies[Math.floor(latencies.length * 0.95)]
          : 0,
      errors,
      passed: errors === 0,
    };

    results.push(result);
    console.log(`  Throughput: ${result.throughputOps} ops/s`);
    console.log(`  Avg: ${result.avgLatencyMs.toFixed(1)}ms  p95: ${result.p95LatencyMs.toFixed(1)}ms`);
    console.log("");
  }

  // Cleanup test keys
  try {
    const keys = await redis.keys("loadtest:*");
    if (keys.length > 0) await redis.del(keys);
  } catch {}

  const passed = results.every((r) => r.passed);
  console.log(`Test ${passed ? "PASSED" : "FAILED"}`);
  return results;
}

if (require.main === module) {
  runRedisLoadTest()
    .then((results) => {
      const report = {
        test: "Redis Performance Load Test",
        timestamp: new Date().toISOString(),
        results,
        passed: results.every((r) => r.passed),
      };
      const fs = require("fs");
      const path = require("path");
      const resultsDir = path.join(__dirname, "../results");
      fs.mkdirSync(resultsDir, { recursive: true });
      fs.writeFileSync(
        path.join(resultsDir, "redis-performance-report.json"),
        JSON.stringify(report, null, 2)
      );
      console.log(`Report saved to ${resultsDir}/redis-performance-report.json`);
      process.exit(report.passed ? 0 : 1);
    })
    .catch((err) => {
      console.error("Redis load test failed:", err);
      process.exit(1);
    });
}

export { runRedisLoadTest, RedisLoadResult };
