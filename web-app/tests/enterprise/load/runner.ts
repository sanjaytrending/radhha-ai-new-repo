/**
 * Enterprise Load Test Runner
 *
 * Orchestrates all load tests and generates a consolidated capacity report.
 *
 * Usage: npx tsx tests/enterprise/load/runner.ts
 */

import { spawn } from "child_process";
import path from "path";
import fs from "fs";

const RESULTS_DIR = path.join(__dirname, "../results");

interface TestResult {
  module: string;
  testFile: string;
  passed: boolean;
  durationMs: number;
  error?: string;
}

async function runTest(file: string): Promise<TestResult> {
  const startTime = Date.now();
  const testPath = path.join(__dirname, file);

  return new Promise((resolve) => {
    const proc = spawn("npx", ["tsx", testPath], {
      stdio: "pipe",
      env: { ...process.env, NODE_ENV: "test" },
    });

    let stdout = "";
    let stderr = "";

    proc.stdout.on("data", (data) => (stdout += data.toString()));
    proc.stderr.on("data", (data) => (stderr += data.toString()));

    proc.on("close", (code) => {
      const duration = Date.now() - startTime;
      resolve({
        module: "Load Testing",
        testFile: file,
        passed: code === 0,
        durationMs: duration,
        error: code !== 0 ? stderr.slice(0, 500) : undefined,
      });
    });

    proc.on("error", (err) => {
      resolve({
        module: "Load Testing",
        testFile: file,
        passed: false,
        durationMs: Date.now() - startTime,
        error: err.message,
      });
    });
  });
}

async function runAll() {
  console.log("=== Enterprise Load Test Runner ===\n");
  fs.mkdirSync(RESULTS_DIR, { recursive: true });

  const tests = [
    "api-throughput.test.ts",
    "websocket-throughput.test.ts",
    "ai-throughput.test.ts",
    "queue-throughput.test.ts",
    "database-concurrency.test.ts",
    "redis-performance.test.ts",
  ];

  const results: TestResult[] = [];
  const startTime = Date.now();

  for (const test of tests) {
    console.log(`\n--- Running: ${test} ---`);
    const result = await runTest(test);
    results.push(result);
    console.log(
      `${result.passed ? "PASS" : "FAIL"} (${(result.durationMs / 1000).toFixed(1)}s)`
    );
  }

  const totalDuration = Date.now() - startTime;
  const passed = results.filter((r) => r.passed).length;
  const failed = results.filter((r) => !r.passed).length;

  const summary = {
    testSuite: "Module 3A — Load Testing",
    timestamp: new Date().toISOString(),
    totalTests: results.length,
    passed,
    failed,
    totalDurationMs: totalDuration,
    results,
    overallPassed: failed === 0,
  };

  const reportPath = path.join(RESULTS_DIR, "load-test-summary.json");
  fs.writeFileSync(reportPath, JSON.stringify(summary, null, 2));
  console.log(`\n=== Load Testing Complete: ${passed}/${results.length} passed ===`);
  console.log(`Summary: ${reportPath}`);
  process.exit(failed > 0 ? 1 : 0);
}

runAll().catch((err) => {
  console.error("Runner failed:", err);
  process.exit(1);
});
