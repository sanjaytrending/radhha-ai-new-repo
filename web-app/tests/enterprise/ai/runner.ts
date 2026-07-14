/**
 * Enterprise AI Quality Certification Runner
 *
 * Orchestrates all AI quality tests.
 *
 * Usage: npx tsx tests/enterprise/ai/runner.ts
 */

import { spawn } from "child_process";
import * as path from "path";
import * as fs from "fs";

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
        module: "AI Quality Certification",
        testFile: file,
        passed: code === 0,
        durationMs: Date.now() - startTime,
        error: code !== 0 ? stderr.slice(0, 500) : undefined,
      });
    });

    proc.on("error", (err) => {
      resolve({
        module: "AI Quality Certification",
        testFile: file,
        passed: false,
        durationMs: Date.now() - startTime,
        error: err.message,
      });
    });
  });
}

async function runAll() {
  console.log("=== Enterprise AI Quality Certification Runner ===\n");
  fs.mkdirSync(RESULTS_DIR, { recursive: true });

  const tests = [
    "golden-answer.test.ts",
    "cost-efficiency.test.ts",
    "hallucination-rate.test.ts",
    "prompt-regression.test.ts",
    "model-benchmark.test.ts",
    "human-handoff.test.ts",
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
    testSuite: "Module 3D — AI Quality Certification",
    timestamp: new Date().toISOString(),
    totalTests: results.length,
    passed,
    failed,
    results,
    overallPassed: failed === 0,
  };

  const reportPath = path.join(RESULTS_DIR, "ai-quality-summary.json");
  fs.writeFileSync(reportPath, JSON.stringify(summary, null, 2));
  console.log(`\n=== AI Quality Certification Complete: ${passed}/${results.length} passed ===`);
  console.log(`Summary: ${reportPath}`);
  process.exit(failed > 0 ? 1 : 0);
}

runAll().catch((err) => {
  console.error("Runner failed:", err);
  process.exit(1);
});
