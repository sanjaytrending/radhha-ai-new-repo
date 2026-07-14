/**
 * Load Test: AI Request Throughput
 *
 * Measures throughput of:
 * - Cost calculation for known/unknown models
 * - Token estimation and routing logic
 * - Model pricing lookups across pricing table
 *
 * This test exercises in-memory functions only — no external API calls.
 *
 * Usage: npx tsx tests/enterprise/load/ai-throughput.test.ts
 */

import { calculateAICost } from "@/lib/ai/gateway";

interface AIThroughputResult {
  test: string;
  operations: number;
  throughputOps: number;
  avgLatencyMs: number;
  p50Ms: number;
  p95Ms: number;
  p99Ms: number;
  errors: number;
  passed: boolean;
}

interface RoutingDecisionResult {
  model: string;
  promptTokens: number;
  completionTokens: number;
  cost: number;
  latencyNs: number;
}

const TEST_MODELS = [
  "gpt-4o",
  "gemini-2.5-pro",
  "gemini-1.5-flash",
  "llama-3.3-70b-versatile",
  "llama-3.1-8b-instant",
  "grok-2-1212",
  "grok-beta",
  "gemini-2.0-flash",
  "gemini-1.5-pro",
  "gemini-2.0-pro",
];

const TEST_PROMPT_SIZES = [100, 500, 1000, 5000, 10000];

function computePercentiles(sorted: number[], p: number): number {
  return sorted.length > 0 ? sorted[Math.floor(sorted.length * p)] || 0 : 0;
}

async function runCostCalculationTest(iterations: number): Promise<AIThroughputResult> {
  const latencies: number[] = [];
  let errors = 0;

  const startTime = Date.now();

  for (let i = 0; i < iterations; i++) {
    for (const model of TEST_MODELS) {
      const promptTokens = TEST_PROMPT_SIZES[Math.floor(Math.random() * TEST_PROMPT_SIZES.length)];
      const completionTokens = Math.floor(promptTokens * (0.2 + Math.random() * 0.8));
      const opStart = process.hrtime.bigint();
      try {
        calculateAICost(model, promptTokens, completionTokens);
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
    test: "Cost calculation",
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

async function runUnknownModelTest(iterations: number): Promise<AIThroughputResult> {
  const latencies: number[] = [];
  let errors = 0;

  const unknownModels = [
    "unknown-model-v1",
    "fake-llm-99b",
    "claude-3-opus",
    "custom-embedding-model",
    "non-existent-v50",
  ];

  const startTime = Date.now();

  for (let i = 0; i < iterations; i++) {
    for (const model of unknownModels) {
      const opStart = process.hrtime.bigint();
      try {
        const cost = calculateAICost(model, 1000, 500);
        if (cost !== 0) errors++;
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
    test: "Unknown model cost (fallback)",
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

async function runMixedRoutingTest(iterations: number): Promise<AIThroughputResult> {
  const latencies: number[] = [];
  let errors = 0;

  const allModels = [...TEST_MODELS, "unknown-routing-model", "another-fake"];

  const startTime = Date.now();

  for (let i = 0; i < iterations; i++) {
    for (const model of allModels) {
      const pt = Math.floor(Math.random() * 10000);
      const ct = Math.floor(pt * (0.1 + Math.random() * 0.9));
      const opStart = process.hrtime.bigint();
      try {
        calculateAICost(model, pt, ct);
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
    test: "Mixed model routing",
    operations: total,
    throughputOps: Math.round(total / elapsedSec),
    avgLatencyMs: total > 0 ? latencies.reduce((a, b) => a + b, 0) / total : 0,
    p50Ms: computePercentiles(latencies, 0.5),
    p95Ms: computePercentiles(latencies, 0.95),
    p99Ms: computePercentiles(latencies, 0.99),
    errors,
    passed: errors / total < 0.01,
  };
}

async function runAIThroughputTest() {
  console.log("\n=== Load Test: AI Request Throughput ===\n");

  const ITERATIONS = parseInt(process.env.AI_LOAD_ITERATIONS || "100", 10);

  const scenarios = [
    { name: "Cost calculation", fn: () => runCostCalculationTest(ITERATIONS) },
    { name: "Unknown model fallback", fn: () => runUnknownModelTest(ITERATIONS) },
    { name: "Mixed model routing", fn: () => runMixedRoutingTest(ITERATIONS) },
  ];

  const results: AIThroughputResult[] = [];

  for (const scenario of scenarios) {
    console.log(`Testing: ${scenario.name}...`);
    const result = await scenario.fn();
    results.push(result);
    console.log(`  Throughput: ${result.throughputOps.toLocaleString()} ops/s`);
    console.log(`  Avg: ${result.avgLatencyMs.toFixed(3)}ms  p50: ${result.p50Ms.toFixed(3)}ms  p95: ${result.p95Ms.toFixed(3)}ms  p99: ${result.p99Ms.toFixed(3)}ms`);
    console.log(`  Operations: ${result.operations}  Errors: ${result.errors}`);
    console.log("");
  }

  const passed = results.every((r) => r.passed);
  console.log(`Test ${passed ? "PASSED" : "FAILED"}`);
  return {
    test: "AI Throughput Load Test",
    timestamp: new Date().toISOString(),
    config: { iterations: ITERATIONS },
    results,
    passed,
  };
}

if (require.main === module) {
  runAIThroughputTest()
    .then((report) => {
      const fs = require("fs");
      const path = require("path");
      const resultsDir = path.join(__dirname, "../results");
      fs.mkdirSync(resultsDir, { recursive: true });
      fs.writeFileSync(
        path.join(resultsDir, "load-ai-throughput.json"),
        JSON.stringify(report, null, 2)
      );
      console.log(`Report saved to ${resultsDir}/load-ai-throughput.json`);
      process.exit(report.passed ? 0 : 1);
    })
    .catch((err) => {
      console.error("AI load test failed:", err);
      process.exit(1);
    });
}

export { runAIThroughputTest, AIThroughputResult };
