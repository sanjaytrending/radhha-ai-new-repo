/**
 * DR Validation: Failover Testing
 *
 * Validates failover readiness:
 * - DR plan has failover procedures documented
 * - Standby promotion steps documented
 * - Multi-region failover mentioned
 * - WebSocket failover documented (dual replica)
 * - DNS failover strategy documented
 *
 * Usage: npx tsx tests/enterprise/dr/failover-testing.test.ts
 */

import { existsSync, readFileSync } from "fs";
import path from "path";

interface DRResult {
  category: string;
  check: string;
  passed: boolean;
  details: string;
  severity: "critical" | "high" | "medium";
}

async function runFailoverValidation() {
  console.log("\n=== DR Validation: Failover Testing ===\n");

  const results: DRResult[] = [];
  const drPlanPath = path.join(__dirname, "../../../../docs/disaster-recovery-plan.md");
  const composePath = path.join(__dirname, "../../../../docker-compose.prod.yml");
  const hasDRPlan = existsSync(drPlanPath);
  const hasCompose = existsSync(composePath);

  if (hasDRPlan) {
    const drContent = readFileSync(drPlanPath, "utf-8");

    results.push({
      category: "Failover",
      check: "DR plan has failover procedures documented",
      passed: drContent.includes("promote") || drContent.includes("standby") || drContent.includes("failover"),
      details: drContent.includes("standby") ? "Failover procedures found (standby promotion)" : "No failover procedures",
      severity: "critical",
    });

    results.push({
      category: "Failover",
      check: "Standby promotion steps documented",
      passed: drContent.includes("promote") && drContent.includes("standby"),
      details: drContent.includes("promote") ? "Standby promotion steps documented" : "No standby promotion steps",
      severity: "critical",
    });

    results.push({
      category: "Failover",
      check: "Multi-region failover mentioned",
      passed: drContent.includes("Multi-region") || drContent.includes("multi-region") || drContent.includes("secondary region"),
      details: drContent.includes("secondary region") ? "Multi-region failover scenario documented" : "No multi-region failover",
      severity: "high",
    });

    results.push({
      category: "Failover",
      check: "WebSocket failover documented (dual replica)",
      passed: drContent.includes("WebSocket") && (drContent.includes("replica") || drContent.includes("dual")),
      details: drContent.includes("WebSocket") ? "WebSocket failover with dual replica architecture documented" : "No WebSocket failover",
      severity: "high",
    });

    results.push({
      category: "Failover",
      check: "DNS failover strategy documented",
      passed: drContent.includes("DNS") || drContent.includes("dns"),
      details: drContent.includes("DNS") ? "DNS failover strategy documented" : "No DNS failover strategy",
      severity: "high",
    });
  } else {
    results.push({
      category: "Failover",
      check: "DR plan exists",
      passed: false,
      details: "No disaster recovery plan found",
      severity: "critical",
    });
  }

  // Verify dual replica WebSocket in docker-compose
  if (hasCompose) {
    const composeContent = readFileSync(composePath, "utf-8");
    const websocketReplicas = (composeContent.match(/websocket-server/g) || []).length;
    results.push({
      category: "Failover",
      check: "Docker Compose defines dual WebSocket replicas",
      passed: websocketReplicas >= 2,
      details: `${websocketReplicas} WebSocket server definitions found in docker-compose.prod.yml`,
      severity: "critical",
    });
  } else {
    results.push({
      category: "Failover",
      check: "Docker Compose production file exists",
      passed: false,
      details: "No docker-compose.prod.yml found",
      severity: "critical",
    });
  }

  for (const r of results) {
    console.log(`  ${r.passed ? "PASS" : "FAIL"} [${r.severity}] ${r.check}`);
    console.log(`    ${r.details}`);
  }

  const passed = results.filter((r) => r.passed).length;
  const total = results.length;
  console.log(`\n=== Failover Testing: ${passed}/${total} passed ===`);
  return results;
}

if (require.main === module) {
  runFailoverValidation()
    .then((results) => {
      const fs = require("fs");
      const p = require("path");
      const resultsDir = p.join(__dirname, "../results");
      fs.mkdirSync(resultsDir, { recursive: true });
      fs.writeFileSync(
        p.join(resultsDir, "dr-failover-testing.json"),
        JSON.stringify({ test: "DR: Failover Testing", timestamp: new Date().toISOString(), results, passed: results.every((r) => r.passed) }, null, 2)
      );
      process.exit(results.every((r) => r.passed) ? 0 : 1);
    })
    .catch((err) => {
      console.error("Failover validation failed:", err);
      process.exit(1);
    });
}

export { runFailoverValidation, DRResult };
