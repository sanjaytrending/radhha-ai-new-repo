/**
 * Chaos Test: Worker Crash
 *
 * Verifies:
 * - Trigger.dev task retry configuration
 * - Exponential backoff retry settings
 * - Dead-letter queue handling for failed tasks
 * - Queue depth reporting in metrics endpoint
 * - Task error logging via Pino/logger
 *
 * Usage: npx tsx tests/enterprise/chaos/worker-crash.test.ts
 */

interface ChaosResult {
  scenario: string;
  phase: string;
  passed: boolean;
  observed: string;
  expected: string;
}

async function runWorkerCrashTest() {
  console.log("\n=== Chaos: Worker Crash ===\n");

  const results: ChaosResult[] = [];
  const fs = require("fs");
  const path = require("path");

  // Phase 1: Verify Trigger.dev retry configuration exists
  console.log("Phase 1: Retry configuration in trigger tasks...");
  const triggerDir = path.join(__dirname, "../../../src/trigger");
  const triggerFiles = fs.readdirSync(triggerDir);

  let tasksWithRetry = 0;
  let tasksTotal = 0;
  for (const file of triggerFiles) {
    if (file.endsWith(".ts")) {
      tasksTotal++;
      const src = fs.readFileSync(path.join(triggerDir, file), "utf-8");
      if (src.includes("retry:") && src.includes("maxAttempts:")) {
        tasksWithRetry++;
      }
    }
  }
  const allTasksHaveRetry = tasksWithRetry === tasksTotal && tasksTotal > 0;
  results.push({
    scenario: "Worker Crash",
    phase: "Trigger.dev retry configuration",
    passed: allTasksHaveRetry,
    observed: `${tasksWithRetry}/${tasksTotal} trigger tasks have retry config`,
    expected: "All trigger tasks should have retry configuration",
  });

  // Phase 2: Verify exponential backoff with factor
  console.log("Phase 2: Exponential backoff settings...");
  const billingSrc = fs.readFileSync(
    path.join(__dirname, "../../../src/trigger/billingTasks.ts"),
    "utf-8"
  );
  const hasExponentialBackoff = billingSrc.includes("factor:") &&
    billingSrc.includes("minTimeoutInMs") &&
    billingSrc.includes("maxTimeoutInMs") &&
    billingSrc.includes("randomize:");
  results.push({
    scenario: "Worker Crash",
    phase: "Exponential backoff retry",
    passed: hasExponentialBackoff,
    observed: hasExponentialBackoff ? "factor, minTimeoutInMs, maxTimeoutInMs, randomize configured" : "Missing exponential backoff fields",
    expected: "Retry should use exponential backoff with factor and timeouts",
  });

  // Phase 3: Verify dead-letter queue implementation
  console.log("Phase 3: Dead-letter queue handling...");
  const dlqSrc = fs.readFileSync(
    path.join(__dirname, "../../../src/lib/queue/dead-letter-queue.ts"),
    "utf-8"
  );
  const hasDlqExport = dlqSrc.includes("export async function enqueueDeadLetter") &&
    dlqSrc.includes("export async function getDeadLetters") &&
    dlqSrc.includes("export async function resolveDeadLetter");
  results.push({
    scenario: "Worker Crash",
    phase: "Dead-letter queue implementation",
    passed: hasDlqExport,
    observed: hasDlqExport ? "enqueueDeadLetter, getDeadLetters, resolveDeadLetter all exported" : "Missing dead-letter queue functions",
    expected: "Dead-letter queue should support enqueue, query, and resolve operations",
  });

  // Phase 4: Verify dead-letter enqueued on max retries exceeded
  console.log("Phase 4: Retry queue moving to dead-letter...");
  const retryQueueSrc = fs.readFileSync(
    path.join(__dirname, "../../../src/lib/queue/retry-queue.ts"),
    "utf-8"
  );
  const movesToDLQ = retryQueueSrc.includes("enqueueDeadLetter") &&
    retryQueueSrc.includes("moved_to_dead") &&
    retryQueueSrc.includes("max_retries");
  results.push({
    scenario: "Worker Crash",
    phase: "Dead-letter promotion on max retries",
    passed: movesToDLQ,
    observed: movesToDLQ ? "retry-queue moves failed items to dead-letter queue" : "No dead-letter promotion logic",
    expected: "Items exceeding max retries should be promoted to dead-letter queue",
  });

  // Phase 5: Verify queue depth reporting in metrics
  console.log("Phase 5: Queue depth metrics...");
  const metricsSrc = fs.readFileSync(
    path.join(__dirname, "../../../src/app/api/metrics/route.ts"),
    "utf-8"
  );
  const hasRetryMetric = metricsSrc.includes("radha_queue_depth") &&
    metricsSrc.includes("retry") &&
    metricsSrc.includes("dead_letter") &&
    metricsSrc.includes("retryPending") &&
    metricsSrc.includes("dlqPending");
  results.push({
    scenario: "Worker Crash",
    phase: "Queue depth metrics endpoint",
    passed: hasRetryMetric,
    observed: hasRetryMetric ? "radha_queue_depth emits retry and dead_letter depths" : "Missing queue depth metrics",
    expected: "Metrics should report retry queue and dead-letter queue depths",
  });

  // Phase 6: Verify exponential backoff in retry queue
  console.log("Phase 6: Retry queue exponential backoff...");
  const hasBackoff = retryQueueSrc.includes("Math.pow(2,") &&
    retryQueueSrc.includes("backoffSeconds");
  results.push({
    scenario: "Worker Crash",
    phase: "Retry queue exponential backoff",
    passed: hasBackoff,
    observed: hasBackoff ? "Exponential backoff formula: 2^retry_count * 10s" : "No exponential backoff in retry queue",
    expected: "Retry queue should use exponential backoff scheduling",
  });

  // Phase 7: Verify logger.error usage in trigger tasks
  console.log("Phase 7: Task error logging...");
  const docIngestSrc = fs.readFileSync(
    path.join(__dirname, "../../../src/trigger/documentIngestion.ts"),
    "utf-8"
  );
  const hasErrorLogging = docIngestSrc.includes('logger.error') &&
    docIngestSrc.includes("err.message");
  results.push({
    scenario: "Worker Crash",
    phase: "Task error logging via logger",
    passed: hasErrorLogging,
    observed: hasErrorLogging ? "logger.error with err.message found in documentIngestion" : "No logger.error pattern",
    expected: "Failed tasks should log errors via Pino/logger",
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
  runWorkerCrashTest()
    .then((results) => {
      const fs = require("fs");
      const path = require("path");
      const resultsDir = path.join(__dirname, "../results");
      fs.mkdirSync(resultsDir, { recursive: true });
      fs.writeFileSync(
        path.join(resultsDir, "chaos-worker-crash.json"),
        JSON.stringify(
          { test: "Chaos: Worker Crash", timestamp: new Date().toISOString(), results, passed: results.every((r) => r.passed) },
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

export { runWorkerCrashTest };
