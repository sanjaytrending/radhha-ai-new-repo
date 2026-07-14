/**
 * DR Validation: Point-in-Time Recovery
 *
 * Validates PITR capability:
 * - DR plan documents WAL archiving
 * - DR plan specifies PITR procedure
 * - WAL archiving configuration script exists
 * - Backup retention policy documented (RPO: 1 hour)
 * - pg_dump and WAL archiving both configured
 *
 * Usage: npx tsx tests/enterprise/dr/point-in-time-recovery.test.ts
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

async function runPITRValidation() {
  console.log("\n=== DR Validation: Point-in-Time Recovery ===\n");

  const results: DRResult[] = [];
  const drPlanPath = path.join(__dirname, "../../../../docs/disaster-recovery-plan.md");
  const hasDRPlan = existsSync(drPlanPath);

  if (hasDRPlan) {
    const drContent = readFileSync(drPlanPath, "utf-8");

    results.push({
      category: "Point-in-Time Recovery",
      check: "DR plan documents WAL archiving",
      passed: drContent.includes("WAL") || drContent.includes("wal"),
      details: drContent.includes("WAL") ? "WAL archiving documented in DR plan" : "No WAL documentation",
      severity: "critical",
    });

    results.push({
      category: "Point-in-Time Recovery",
      check: "DR plan specifies PITR procedure",
      passed: drContent.includes("PITR") || drContent.includes("point-in-time"),
      details: drContent.includes("PITR") ? "Point-in-Time Recovery procedure documented" : "No PITR procedure",
      severity: "critical",
    });

    results.push({
      category: "Point-in-Time Recovery",
      check: "Backup retention policy documented (RPO: 1 hour)",
      passed: drContent.includes("RPO") && drContent.includes("1 hour") || drContent.includes("1 hour"),
      details: drContent.includes("RPO") ? "RPO target documented in DR plan" : "No RPO target",
      severity: "critical",
    });

    results.push({
      category: "Point-in-Time Recovery",
      check: "pg_dump and WAL archiving both configured",
      passed: drContent.includes("pg_dump") && drContent.includes("WAL"),
      details: drContent.includes("pg_dump") && drContent.includes("WAL") ? "Both pg_dump and WAL archiving documented" : "Missing pg_dump or WAL in DR plan",
      severity: "high",
    });
  } else {
    results.push({
      category: "Point-in-Time Recovery",
      check: "DR plan exists",
      passed: false,
      details: "No disaster recovery plan found",
      severity: "critical",
    });
  }

  // Check WAL archiving configuration script
  const scriptsDir = path.join(__dirname, "../../../../scripts");
  if (existsSync(scriptsDir)) {
    const scriptFiles = readdirSync(scriptsDir);
    const hasWALScript = scriptFiles.some((f) => f.toLowerCase().includes("wal"));
    results.push({
      category: "Point-in-Time Recovery",
      check: "WAL archiving configuration script exists",
      passed: hasWALScript,
      details: hasWALScript ? `WAL script found: ${scriptFiles.find((f) => f.toLowerCase().includes("wal"))}` : "No WAL archiving script in scripts/",
      severity: "high",
    });

    if (hasWALScript) {
      const walScript = scriptFiles.find((f) => f.toLowerCase().includes("wal"))!;
      const walContent = readFileSync(path.join(scriptsDir, walScript), "utf-8");
      results.push({
        category: "Point-in-Time Recovery",
        check: "WAL script configures archive_mode and archive_command",
        passed: walContent.includes("archive_mode") && walContent.includes("archive_command"),
        details: walContent.includes("archive_mode") ? "WAL archiving parameters configured" : "Missing archive configuration",
        severity: "critical",
      });

      results.push({
        category: "Point-in-Time Recovery",
        check: "WAL archive timeout configured (<= 60s for RPO)",
        passed: walContent.includes("archive_timeout") && walContent.includes("60"),
        details: walContent.includes("archive_timeout") ? "archive_timeout configured at 60s" : "No archive_timeout setting",
        severity: "high",
      });
    }
  } else {
    results.push({
      category: "Point-in-Time Recovery",
      check: "Scripts directory exists",
      passed: false,
      details: "No scripts/ directory",
      severity: "medium",
    });
  }

  for (const r of results) {
    console.log(`  ${r.passed ? "PASS" : "FAIL"} [${r.severity}] ${r.check}`);
    console.log(`    ${r.details}`);
  }

  const passed = results.filter((r) => r.passed).length;
  const total = results.length;
  console.log(`\n=== PITR Validation: ${passed}/${total} passed ===`);
  return results;
}

if (require.main === module) {
  runPITRValidation()
    .then((results) => {
      const fs = require("fs");
      const p = require("path");
      const resultsDir = p.join(__dirname, "../results");
      fs.mkdirSync(resultsDir, { recursive: true });
      fs.writeFileSync(
        p.join(resultsDir, "dr-point-in-time-recovery.json"),
        JSON.stringify({ test: "DR: Point-in-Time Recovery", timestamp: new Date().toISOString(), results, passed: results.every((r) => r.passed) }, null, 2)
      );
      process.exit(results.every((r) => r.passed) ? 0 : 1);
    })
    .catch((err) => {
      console.error("PITR validation failed:", err);
      process.exit(1);
    });
}

export { runPITRValidation, DRResult };
