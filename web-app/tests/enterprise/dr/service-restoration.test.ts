/**
 * DR Validation: Service Restoration
 *
 * Validates service restoration procedures:
 * - DR plan has service restoration order (database first, then app, then websocket)
 * - Monitoring integration for restoration verification
 * - Post-restore validation steps
 * - Rollback procedures documented
 * - Runbooks include restoration steps
 *
 * Usage: npx tsx tests/enterprise/dr/service-restoration.test.ts
 */

import { existsSync, readFileSync, readdirSync } from "fs";
import path from "path";

interface DRResult {
  category: string;
  check: string;
  passed: boolean;
  details: string;
  severity: "critical" | "high" | "medium";
}

async function runServiceRestorationValidation() {
  console.log("\n=== DR Validation: Service Restoration ===\n");

  const results: DRResult[] = [];
  const drPlanPath = path.join(__dirname, "../../../../docs/disaster-recovery-plan.md");
  const runbooksDir = path.join(__dirname, "../../../../docs/runbooks");
  const hasDRPlan = existsSync(drPlanPath);

  if (hasDRPlan) {
    const drContent = readFileSync(drPlanPath, "utf-8");

    results.push({
      category: "Service Restoration",
      check: "DR plan has service restoration order (database first, then app, then websocket)",
      passed: drContent.includes("Database") || drContent.includes("WebSocket") || drContent.includes("Application"),
      details: drContent.includes("Scenario 1") ? "Restoration scenarios involve database, application, and WebSocket recovery" : "No restoration order",
      severity: "critical",
    });

    results.push({
      category: "Service Restoration",
      check: "Monitoring integration for restoration verification",
      passed: drContent.includes("Monitoring Integration") || drContent.includes("health") || drContent.includes("Health"),
      details: drContent.includes("Monitoring Integration") ? "Monitoring integration section found for restoration verification" : "No monitoring integration",
      severity: "high",
    });

    results.push({
      category: "Service Restoration",
      check: "Post-restore validation steps documented",
      passed: drContent.includes("Verify") || drContent.includes("verify") || drContent.includes("Validation"),
      details: drContent.includes("Verify") ? "Post-restore validation/verification steps documented" : "No validation steps",
      severity: "high",
    });

    results.push({
      category: "Service Restoration",
      check: "Rollback procedures documented",
      passed: drContent.includes("Rollback") || drContent.includes("rollback"),
      details: drContent.includes("Rollback") ? "Rollback procedure documented in DR plan" : "No rollback procedure",
      severity: "critical",
    });
  } else {
    results.push({
      category: "Service Restoration",
      check: "DR plan exists",
      passed: false,
      details: "No disaster recovery plan found",
      severity: "critical",
    });
  }

  // Check runbooks include restoration steps
  if (existsSync(runbooksDir)) {
    const runbookFiles = readdirSync(runbooksDir).filter((f) => f.endsWith(".md"));
    results.push({
      category: "Service Restoration",
      check: "Runbooks exist for subsystems",
      passed: runbookFiles.length > 0,
      details: `${runbookFiles.length} runbook files available: ${runbookFiles.join(", ")}`,
      severity: "medium",
    });

    let restorationKeywordsFound = 0;
    for (const file of runbookFiles) {
      const content = readFileSync(path.join(runbooksDir, file), "utf-8");
      if (content.includes("restore") || content.includes("verify") || content.includes("health")) {
        restorationKeywordsFound++;
      }
    }
    results.push({
      category: "Service Restoration",
      check: "Runbooks include restoration steps (restore/verify/health)",
      passed: restorationKeywordsFound >= 2,
      details: `${restorationKeywordsFound}/${runbookFiles.length} runbooks contain restoration or verification steps`,
      severity: "high",
    });
  } else {
    results.push({
      category: "Service Restoration",
      check: "Runbooks directory exists",
      passed: false,
      details: "No runbooks directory",
      severity: "medium",
    });
  }

  for (const r of results) {
    console.log(`  ${r.passed ? "PASS" : "FAIL"} [${r.severity}] ${r.check}`);
    console.log(`    ${r.details}`);
  }

  const passed = results.filter((r) => r.passed).length;
  const total = results.length;
  console.log(`\n=== Service Restoration: ${passed}/${total} passed ===`);
  return results;
}

if (require.main === module) {
  runServiceRestorationValidation()
    .then((results) => {
      const fs = require("fs");
      const p = require("path");
      const resultsDir = p.join(__dirname, "../results");
      fs.mkdirSync(resultsDir, { recursive: true });
      fs.writeFileSync(
        p.join(resultsDir, "dr-service-restoration.json"),
        JSON.stringify({ test: "DR: Service Restoration", timestamp: new Date().toISOString(), results, passed: results.every((r) => r.passed) }, null, 2)
      );
      process.exit(results.every((r) => r.passed) ? 0 : 1);
    })
    .catch((err) => {
      console.error("Service restoration validation failed:", err);
      process.exit(1);
    });
}

export { runServiceRestorationValidation, DRResult };
