/**
 * Load Test: Queue Throughput
 *
 * Measures:
 * - Tenant queue fairness dispatch throughput
 * - Release throughput
 * - Tier limit enforcement (free/standard/premium/enterprise)
 * - Error rates by tier
 *
 * Usage: npx tsx tests/enterprise/load/queue-throughput.test.ts
 */

import { canDispatchTenantJob, releaseTenantJob } from "@/lib/queue/tenant-queue";

interface QueueThroughputResult {
  test: string;
  tier: string;
  operations: number;
  throughputOps: number;
  avgLatencyMs: number;
  p50Ms: number;
  p95Ms: number;
  p99Ms: number;
  errors: number;
  passed: boolean;
}

const TIERS = ["free", "standard", "premium", "enterprise"] as const;

function computePercentiles(sorted: number[], p: number): number {
  return sorted.length > 0 ? sorted[Math.floor(sorted.length * p)] || 0 : 0;
}

async function runDispatchTest(
  tier: string,
  hotelCount: number,
  jobsPerHotel: number
): Promise<QueueThroughputResult> {
  const latencies: number[] = [];
  let errors = 0;
  let dispatched = 0;

  const hotelIds = Array.from({ length: hotelCount }, (_, i) => `loadtest-${tier}-hotel-${i}`);

  const startTime = Date.now();

  for (const hotelId of hotelIds) {
    for (let j = 0; j < jobsPerHotel; j++) {
      const jobId = `job-${hotelId}-${j}`;
      const opStart = process.hrtime.bigint();
      try {
        const ok = canDispatchTenantJob(hotelId, jobId);
        if (ok) {
          dispatched++;
        }
        const elapsed = Number(process.hrtime.bigint() - opStart);
        latencies.push(elapsed / 1e6);
      } catch {
        errors++;
      }
    }
  }

  const elapsedSec = (Date.now() - startTime) / 1000;
  const total = latencies.length;
  latencies.sort((a, b) => a - b);

  return {
    test: "Dispatch",
    tier,
    operations: total,
    throughputOps: Math.round(total / elapsedSec),
    avgLatencyMs: total > 0 ? latencies.reduce((a, b) => a + b, 0) / total : 0,
    p50Ms: computePercentiles(latencies, 0.5),
    p95Ms: computePercentiles(latencies, 0.95),
    p99Ms: computePercentiles(latencies, 0.99),
    errors,
    passed: errors === 0,
  };
}

async function runReleaseTest(
  tier: string,
  hotelCount: number,
  jobsPerHotel: number
): Promise<QueueThroughputResult> {
  const latencies: number[] = [];
  let errors = 0;

  const hotelIds = Array.from({ length: hotelCount }, (_, i) => `loadtest-release-${tier}-hotel-${i}`);

  for (const hotelId of hotelIds) {
    for (let j = 0; j < jobsPerHotel; j++) {
      canDispatchTenantJob(hotelId, `release-job-${hotelId}-${j}`);
    }
  }

  const startTime = Date.now();

  for (const hotelId of hotelIds) {
    for (let j = 0; j < jobsPerHotel; j++) {
      const jobId = `release-job-${hotelId}-${j}`;
      const opStart = process.hrtime.bigint();
      try {
        releaseTenantJob(hotelId, jobId);
        const elapsed = Number(process.hrtime.bigint() - opStart);
        latencies.push(elapsed / 1e6);
      } catch {
        errors++;
      }
    }
  }

  const elapsedSec = (Date.now() - startTime) / 1000;
  const total = latencies.length;
  latencies.sort((a, b) => a - b);

  return {
    test: "Release",
    tier,
    operations: total,
    throughputOps: Math.round(total / elapsedSec),
    avgLatencyMs: total > 0 ? latencies.reduce((a, b) => a + b, 0) / total : 0,
    p50Ms: computePercentiles(latencies, 0.5),
    p95Ms: computePercentiles(latencies, 0.95),
    p99Ms: computePercentiles(latencies, 0.99),
    errors,
    passed: errors === 0,
  };
}

async function runTierLimitTest(): Promise<QueueThroughputResult> {
  const latencies: number[] = [];
  let errors = 0;
  let limitHits = 0;
  const totalAttempts = 50;

  const tiers: Array<{ tier: string; hotelId: string }> = TIERS.map((t) => ({
    tier: t,
    hotelId: `loadtest-limit-${t}-hotel`,
  }));

  const startTime = Date.now();

  for (const { tier, hotelId } of tiers) {
    for (let j = 0; j < totalAttempts; j++) {
      const jobId = `limit-job-${tier}-${j}`;
      const opStart = process.hrtime.bigint();
      try {
        const ok = canDispatchTenantJob(hotelId, jobId);
        if (!ok) limitHits++;
        const elapsed = Number(process.hrtime.bigint() - opStart);
        latencies.push(elapsed / 1e6);
      } catch {
        errors++;
      }
    }
  }

  const elapsedSec = (Date.now() - startTime) / 1000;
  const total = latencies.length;
  latencies.sort((a, b) => a - b);

  return {
    test: "Tier limit enforcement",
    tier: "all",
    operations: total,
    throughputOps: Math.round(total / elapsedSec),
    avgLatencyMs: total > 0 ? latencies.reduce((a, b) => a + b, 0) / total : 0,
    p50Ms: computePercentiles(latencies, 0.5),
    p95Ms: computePercentiles(latencies, 0.95),
    p99Ms: computePercentiles(latencies, 0.99),
    errors,
    passed: limitHits > 0,
  };
}

async function runQueueLoadTest() {
  console.log("\n=== Load Test: Queue Throughput ===\n");

  const HOTEL_COUNT = 5;
  const JOBS_PER_HOTEL = 20;

  const results: QueueThroughputResult[] = [];

  for (const tier of TIERS) {
    console.log(`Testing tier: ${tier}`);
    console.log(`  Dispatch (${HOTEL_COUNT} hotels, ${JOBS_PER_HOTEL} jobs each)...`);
    const dispatchResult = await runDispatchTest(tier, HOTEL_COUNT, JOBS_PER_HOTEL);
    results.push(dispatchResult);
    console.log(`    Throughput: ${dispatchResult.throughputOps.toLocaleString()} ops/s`);
    console.log(`    Avg: ${dispatchResult.avgLatencyMs.toFixed(3)}ms  p50: ${dispatchResult.p50Ms.toFixed(3)}ms  p95: ${dispatchResult.p95Ms.toFixed(3)}ms`);
    console.log(`    Errors: ${dispatchResult.errors}`);

    console.log(`  Release (${HOTEL_COUNT} hotels, ${JOBS_PER_HOTEL} jobs each)...`);
    const releaseResult = await runReleaseTest(tier, HOTEL_COUNT, JOBS_PER_HOTEL);
    results.push(releaseResult);
    console.log(`    Throughput: ${releaseResult.throughputOps.toLocaleString()} ops/s`);
    console.log(`    Avg: ${releaseResult.avgLatencyMs.toFixed(3)}ms  p50: ${releaseResult.p50Ms.toFixed(3)}ms  p95: ${releaseResult.p95Ms.toFixed(3)}ms`);
    console.log(`    Errors: ${releaseResult.errors}`);
    console.log("");
  }

  console.log("Testing tier limit enforcement...");
  const limitResult = await runTierLimitTest();
  results.push(limitResult);
  console.log(`  Limit hits detected: ${limitResult.passed}`);
  console.log(`  Throughput: ${limitResult.throughputOps.toLocaleString()} ops/s`);
  console.log(`  Avg: ${limitResult.avgLatencyMs.toFixed(3)}ms  p95: ${limitResult.p95Ms.toFixed(3)}ms`);
  console.log("");

  const passed = results.every((r) => r.passed);
  console.log(`Test ${passed ? "PASSED" : "FAILED"}`);
  return {
    test: "Queue Throughput Load Test",
    timestamp: new Date().toISOString(),
    config: { hotelsPerTier: HOTEL_COUNT, jobsPerHotel: JOBS_PER_HOTEL },
    results,
    passed,
  };
}

if (require.main === module) {
  runQueueLoadTest()
    .then((report) => {
      const fs = require("fs");
      const path = require("path");
      const resultsDir = path.join(__dirname, "../results");
      fs.mkdirSync(resultsDir, { recursive: true });
      fs.writeFileSync(
        path.join(resultsDir, "load-queue-throughput.json"),
        JSON.stringify(report, null, 2)
      );
      console.log(`Report saved to ${resultsDir}/load-queue-throughput.json`);
      process.exit(report.passed ? 0 : 1);
    })
    .catch((err) => {
      console.error("Queue load test failed:", err);
      process.exit(1);
    });
}

export { runQueueLoadTest, QueueThroughputResult };
