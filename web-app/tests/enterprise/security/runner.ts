/**
 * Enterprise Security Validation Runner
 *
 * Orchestrates all security validation tests.
 *
 * Usage: npx tsx tests/enterprise/security/runner.ts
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

    let stderr = "";
    proc.stderr.on("data", (data) => (stderr += data.toString()));

    proc.on("close", (code) => {
      resolve({
        module: "Security Validation",
        testFile: file,
        passed: code === 0,
        durationMs: Date.now() - startTime,
        error: code !== 0 ? stderr.slice(0, 500) : undefined,
      });
    });

    proc.on("error", (err) => {
      resolve({
        module: "Security Validation",
        testFile: file,
        passed: false,
        durationMs: Date.now() - startTime,
        error: err.message,
      });
    });
  });
}

async function runAll() {
  console.log("=== Enterprise Security Validation Runner ===\n");
  fs.mkdirSync(RESULTS_DIR, { recursive: true });

  const tests = [
    "rls-verification.test.ts",
    "dependency-scan.test.ts",
    "authentication-review.test.ts",
    "container-scan.test.ts",
    "secret-scanning.test.ts",
    "penetration-test.test.ts",
  ];

  const results: TestResult[] = [];

  for (const test of tests) {
    console.log(`\n--- Running: ${test} ---`);
    const result = await runTest(test);
    results.push(result);
    console.log(`${result.passed ? "PASS" : "FAIL"} (${(result.durationMs / 1000).toFixed(1)}s)`);
  }

  const passed = results.filter((r) => r.passed).length;
  const failed = results.filter((r) => !r.passed).length;

  const summary = {
    testSuite: "Module 3C — Security Validation",
    timestamp: new Date().toISOString(),
    totalTests: results.length,
    passed,
    failed,
    results,
    overallPassed: failed === 0,
  };

  const reportPath = path.join(RESULTS_DIR, "security-validation-summary.json");
  fs.writeFileSync(reportPath, JSON.stringify(summary, null, 2));
  console.log(`\n=== Security Validation Complete: ${passed}/${results.length} passed ===`);
  console.log(`Summary: ${reportPath}`);
  process.exit(failed > 0 ? 1 : 0);
}

runAll().catch((err) => {
  console.error("Runner failed:", err);
  process.exit(1);
});
