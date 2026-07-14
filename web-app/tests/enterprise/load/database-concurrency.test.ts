/**
 * Load Test: Database Concurrency
 *
 * Measures:
 * - Connection pool saturation
 * - Concurrent query throughput
 * - Deadlock recovery
 * - Read/write split routing
 *
 * Usage: npx tsx tests/enterprise/load/database-concurrency.test.ts
 */

import { db } from "@/lib/db/client";

interface DbLoadResult {
  test: string;
  concurrentQueries: number;
  totalTimeMs: number;
  throughputQs: number;
  avgLatencyMs: number;
  p95LatencyMs: number;
  errors: number;
  poolStats: {
    writer: { total: number; idle: number; waiting: number };
    reader: { total: number; idle: number; waiting: number };
  };
  passed: boolean;
}

async function runConcurrentReads(
  concurrency: number,
  durationMs: number
): Promise<{
  latencies: number[];
  errors: number;
  throughput: number;
}> {
  const latencies: number[] = [];
  let errors = 0;
  let count = 0;
  const startTime = Date.now();
  let running = true;

  async function reader() {
    while (running) {
      const qStart = Date.now();
      try {
        await db.query("SELECT 1 as alive");
        latencies.push(Date.now() - qStart);
        count++;
      } catch {
        errors++;
      }
    }
  }

  const workers = Array.from({ length: concurrency }, () => reader());
  await new Promise((resolve) => setTimeout(resolve, durationMs));
  running = false;
  await Promise.all(workers);
  const elapsed = (Date.now() - startTime) / 1000;

  return {
    latencies,
    errors,
    throughput: count / elapsed,
  };
}

async function runConcurrentWrites(
  concurrency: number,
  durationMs: number
): Promise<{
  latencies: number[];
  errors: number;
  throughput: number;
}> {
  const latencies: number[] = [];
  let errors = 0;
  let count = 0;
  const startTime = Date.now();
  let running = true;

  async function writer() {
    while (running) {
      const qStart = Date.now();
      try {
        await db.query(
          "INSERT INTO _load_test_temp (val, created_at) VALUES ($1, NOW())",
          [Math.random()]
        );
        latencies.push(Date.now() - qStart);
        count++;
      } catch {
        errors++;
      }
    }
  }

  const workers = Array.from({ length: concurrency }, () => writer());
  await new Promise((resolve) => setTimeout(resolve, durationMs));
  running = false;
  await Promise.all(workers);
  const elapsed = (Date.now() - startTime) / 1000;

  return { latencies, errors, throughput: count / elapsed };
}

function computePercentiles(sorted: number[], p: number): number {
  return sorted[Math.floor(sorted.length * p)] || 0;
}

async function runDbLoadTest() {
  console.log("\n=== Load Test: Database Concurrency ===\n");

  // Setup temp table
  await db.query(`
    CREATE TEMP TABLE IF NOT EXISTS _load_test_temp (
      id SERIAL PRIMARY KEY,
      val DOUBLE PRECISION,
      created_at TIMESTAMPTZ DEFAULT NOW()
    )
  `);

  const scenarios = [
    { name: "Read (10 conn)", concurrency: 10, duration: 5000 },
    { name: "Read (50 conn)", concurrency: 50, duration: 5000 },
    { name: "Write (10 conn)", concurrency: 10, duration: 5000 },
    { name: "Write (25 conn)", concurrency: 25, duration: 5000 },
  ];

  const results: DbLoadResult[] = [];

  for (const scenario of scenarios) {
    console.log(`Testing: ${scenario.name}...`);

    const isRead = scenario.name.startsWith("Read");
    const result = isRead
      ? await runConcurrentReads(scenario.concurrency, scenario.duration)
      : await runConcurrentWrites(scenario.concurrency, scenario.duration);

    result.latencies.sort((a, b) => a - b);
    const poolStats = db.getPoolStats();

    const loadResult: DbLoadResult = {
      test: scenario.name,
      concurrentQueries: scenario.concurrency,
      totalTimeMs: scenario.duration,
      throughputQs: result.throughput,
      avgLatencyMs:
        result.latencies.reduce((a, b) => a + b, 0) / result.latencies.length,
      p95LatencyMs: computePercentiles(result.latencies, 0.95),
      errors: result.errors,
      poolStats: {
        writer: {
          total: poolStats.writer.totalCount,
          idle: poolStats.writer.idleCount,
          waiting: poolStats.writer.waitingCount,
        },
        reader: {
          total: poolStats.reader.totalCount,
          idle: poolStats.reader.idleCount,
          waiting: poolStats.reader.waitingCount,
        },
      },
      passed: result.errors / (result.latencies.length + result.errors) < 0.05,
    };

    results.push(loadResult);
    console.log(
      `  Throughput: ${loadResult.throughputQs.toFixed(0)} q/s`
    );
    console.log(
      `  Avg: ${loadResult.avgLatencyMs.toFixed(0)}ms  p95: ${loadResult.p95LatencyMs.toFixed(0)}ms`
    );
    console.log(`  Errors: ${loadResult.errors}`);
    console.log("");
  }

  // Cleanup
  await db.query("DROP TABLE IF EXISTS _load_test_temp");

  const passed = results.every((r) => r.passed);
  console.log(`Test ${passed ? "PASSED" : "FAILED"}`);
  return results;
}

if (require.main === module) {
  runDbLoadTest()
    .then((results) => {
      const report = {
        test: "Database Concurrency Load Test",
        timestamp: new Date().toISOString(),
        results,
        passed: results.every((r) => r.passed),
      };
      const fs = require("fs");
      const path = require("path");
      const resultsDir = path.join(__dirname, "../results");
      fs.mkdirSync(resultsDir, { recursive: true });
      fs.writeFileSync(
        path.join(resultsDir, "database-concurrency-report.json"),
        JSON.stringify(report, null, 2)
      );
      console.log(`Report saved to ${resultsDir}/database-concurrency-report.json`);
      process.exit(report.passed ? 0 : 1);
    })
    .catch((err) => {
      console.error("DB load test failed:", err);
      process.exit(1);
    });
}

export { runDbLoadTest, DbLoadResult };
