/**
 * Load Test: API Throughput
 *
 * Measures:
 * - Health endpoint throughput (req/s)
 * - Metrics endpoint throughput
 * - Concurrent request handling
 * - Response time distribution (p50, p95, p99)
 *
 * Usage: npx tsx tests/enterprise/load/api-throughput.test.ts
 */

const TARGET_URL = process.env.TARGET_URL || "http://localhost:3000";
const CONCURRENCY = parseInt(process.env.LOAD_CONCURRENCY || "50", 10);
const DURATION_SECONDS = parseInt(process.env.LOAD_DURATION || "30", 10);

interface LoadResult {
  endpoint: string;
  totalRequests: number;
  successfulRequests: number;
  failedRequests: number;
  throughputReqS: number;
  p50Ms: number;
  p95Ms: number;
  p99Ms: number;
  avgMs: number;
  maxMs: number;
  minMs: number;
}

async function measureEndpoint(
  url: string,
  concurrent: number,
  durationMs: number
): Promise<LoadResult> {
  const latencies: number[] = [];
  let successCount = 0;
  let failCount = 0;
  const startTime = Date.now();
  let running = true;

  async function worker() {
    while (running) {
      const reqStart = Date.now();
      try {
        const res = await fetch(url);
        if (res.ok) successCount++;
        else failCount++;
      } catch {
        failCount++;
      }
      const elapsed = Date.now() - reqStart;
      latencies.push(elapsed);
    }
  }

  const workers = Array.from({ length: concurrent }, () => worker());
  await new Promise((resolve) => setTimeout(resolve, durationMs));
  running = false;
  await Promise.all(workers);
  const elapsedSec = (Date.now() - startTime) / 1000;

  latencies.sort((a, b) => a - b);
  const total = latencies.length;
  const avg = latencies.reduce((a, b) => a + b, 0) / total;

  return {
    endpoint: url.replace(TARGET_URL, ""),
    totalRequests: total,
    successfulRequests: successCount,
    failedRequests: failCount,
    throughputReqS: total / elapsedSec,
    p50Ms: latencies[Math.floor(total * 0.5)] || 0,
    p95Ms: latencies[Math.floor(total * 0.95)] || 0,
    p99Ms: latencies[Math.floor(total * 0.99)] || 0,
    avgMs: avg,
    maxMs: latencies[total - 1] || 0,
    minMs: latencies[0] || 0,
  };
}

async function runHealthTest() {
  console.log(`\n=== Load Test: API Throughput ===`);
  console.log(`Target: ${TARGET_URL}`);
  console.log(`Concurrency: ${CONCURRENCY}`);
  console.log(`Duration: ${DURATION_SECONDS}s\n`);

  const endpoints = [
    `${TARGET_URL}/api/health`,
    `${TARGET_URL}/api/metrics`,
  ];

  const results: LoadResult[] = [];

  for (const endpoint of endpoints) {
    console.log(`Testing: ${endpoint}`);
    const result = await measureEndpoint(endpoint, CONCURRENCY, DURATION_SECONDS * 1000);
    results.push(result);
    console.log(`  Throughput: ${result.throughputReqS.toFixed(0)} req/s`);
    console.log(`  p50: ${result.p50Ms.toFixed(0)}ms  p95: ${result.p95Ms.toFixed(0)}ms  p99: ${result.p99Ms.toFixed(0)}ms`);
    console.log(`  Success: ${result.successfulRequests}  Failed: ${result.failedRequests}`);
    console.log("");
  }

  const report = {
    test: "API Throughput Load Test",
    timestamp: new Date().toISOString(),
    config: { target: TARGET_URL, concurrency: CONCURRENCY, duration: DURATION_SECONDS },
    results,
    passed: results.every((r) => r.failedRequests / r.totalRequests < 0.01),
  };

  console.log(`Test ${report.passed ? "PASSED" : "FAILED"}`);
  return report;
}

if (require.main === module) {
  runHealthTest()
    .then((report) => {
      const fs = require("fs");
      const path = require("path");
      const resultsDir = path.join(__dirname, "../results");
      fs.mkdirSync(resultsDir, { recursive: true });
      fs.writeFileSync(
        path.join(resultsDir, "api-throughput-report.json"),
        JSON.stringify(report, null, 2)
      );
      console.log(`Report saved to ${resultsDir}/api-throughput-report.json`);
      process.exit(report.passed ? 0 : 1);
    })
    .catch((err) => {
      console.error("Load test failed:", err);
      process.exit(1);
    });
}

export { runHealthTest, measureEndpoint, LoadResult };
