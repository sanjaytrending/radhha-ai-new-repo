/**
 * Operations Validation: On-Call Procedures
 *
 * Verifies:
 * - DR plan has contact/escalation section
 * - Alertmanager has notification routing
 * - Alert severity levels defined (critical/warning/info)
 * - Runbooks exist for subsystems
 * - Monitoring dashboards exist (Grafana)
 *
 * Usage: npx tsx tests/enterprise/operations/oncall-procedures.test.ts
 */

import { existsSync, readFileSync, readdirSync } from "fs";
import path from "path";

interface OpsResult {
  category: string;
  check: string;
  passed: boolean;
  details: string;
}

async function runOncallProceduresValidation() {
  console.log("\n=== Operations: On-Call Procedures Validation ===\n");

  const results: OpsResult[] = [];

  // Check 1: DR plan has contact/escalation section
  const drPlanPath = path.join(__dirname, "../../../../docs/disaster-recovery-plan.md");
  const hasDRPlan = existsSync(drPlanPath);
  if (hasDRPlan) {
    const drContent = readFileSync(drPlanPath, "utf-8");
    results.push({
      category: "On-Call",
      check: "DR plan has contact/escalation section",
      passed: drContent.includes("Contact") && drContent.includes("Escalation"),
      details: drContent.includes("Contact") ? "Contact and escalation section found in DR plan" : "No contact/escalation section",
    });
  } else {
    results.push({
      category: "On-Call",
      check: "DR plan exists",
      passed: false,
      details: "No disaster recovery plan found",
    });
  }

  // Check 2: Alertmanager has notification routing
  const alertmanagerPath = path.join(__dirname, "../../../../monitoring/alertmanager/alertmanager.yml");
  const hasAlertmanager = existsSync(alertmanagerPath);
  if (hasAlertmanager) {
    const amConfig = readFileSync(alertmanagerPath, "utf-8");
    results.push({
      category: "On-Call",
      check: "Alertmanager has notification routing",
      passed: amConfig.includes("routes") && amConfig.includes("receiver"),
      details: amConfig.includes("routes") ? "Alertmanager routes and receivers configured" : "No routing configuration",
    });

    // Check 3: Alert severity levels defined
    results.push({
      category: "On-Call",
      check: "Alert severity levels defined (critical/warning)",
      passed: amConfig.includes("critical") && amConfig.includes("warning"),
      details: amConfig.includes("critical") && amConfig.includes("warning") ? "Critical and warning severity routing defined" : "Missing severity levels",
    });

    // Check notification channels
    const hasSlack = amConfig.includes("slack");
    const hasEmail = amConfig.includes("email");
    results.push({
      category: "On-Call",
      check: "Notification channels configured (Slack + Email)",
      passed: hasSlack && hasEmail,
      details: hasSlack && hasEmail ? "Slack and email notification channels configured" : `Slack: ${hasSlack}, Email: ${hasEmail}`,
    });
  } else {
    results.push({
      category: "On-Call",
      check: "Alertmanager configuration exists",
      passed: false,
      details: "No alertmanager.yml found",
    });
  }

  // Check 4: Runbooks exist for subsystems
  const runbooksDir = path.join(__dirname, "../../../../docs/runbooks");
  if (existsSync(runbooksDir)) {
    const runbookFiles = readdirSync(runbooksDir).filter((f) => f.endsWith(".md"));
    results.push({
      category: "On-Call",
      check: `Runbooks exist for subsystems (${runbookFiles.length} found)`,
      passed: runbookFiles.length >= 2,
      details: runbookFiles.length > 0 ? `Available runbooks: ${runbookFiles.join(", ")}` : "No runbook files",
    });
  } else {
    results.push({
      category: "On-Call",
      check: "Runbooks directory exists",
      passed: false,
      details: "No runbooks directory",
    });
  }

  // Check 5: Monitoring dashboards exist (Grafana)
  const grafanaDir = path.join(__dirname, "../../../../monitoring/grafana/dashboards");
  if (existsSync(grafanaDir)) {
    const dashboards = readdirSync(grafanaDir).filter((f) => f.endsWith(".json"));
    results.push({
      category: "On-Call",
      check: `Grafana monitoring dashboard exists (${dashboards.length} found)`,
      passed: dashboards.length > 0,
      details: dashboards.length > 0 ? `Grafana dashboard: ${dashboards.join(", ")}` : "No Grafana dashboards",
    });
  } else {
    results.push({
      category: "On-Call",
      check: "Grafana dashboards directory exists",
      passed: false,
      details: "No Grafana dashboards directory",
    });
  }

  // Check 6: Prometheus alerting rules for on-call triggers
  const alertsPath = path.join(__dirname, "../../../../monitoring/prometheus/alerts/radha-alerts.yml");
  if (existsSync(alertsPath)) {
    const alerts = readFileSync(alertsPath, "utf-8");
    const alertCount = (alerts.match(/alert:/g) || []).length;
    results.push({
      category: "On-Call",
      check: `Alerting rules defined (${alertCount} alerts)`,
      passed: alertCount >= 3,
      details: `${alertCount} alert rules configured for on-call triggers`,
    });
  } else {
    results.push({
      category: "On-Call",
      check: "Prometheus alert rules exist",
      passed: false,
      details: "No alert rules file",
    });
  }

  for (const r of results) {
    console.log(`  ${r.passed ? "PASS" : "FAIL"}: ${r.check}`);
    console.log(`    ${r.details}`);
  }

  const passed = results.filter((r) => r.passed).length;
  const total = results.length;
  console.log(`\n=== On-Call Procedures: ${passed}/${total} checks passed ===`);
  return results;
}

if (require.main === module) {
  runOncallProceduresValidation()
    .then((results) => {
      const fs = require("fs");
      const p = require("path");
      const resultsDir = p.join(__dirname, "../results");
      fs.mkdirSync(resultsDir, { recursive: true });
      fs.writeFileSync(
        p.join(resultsDir, "operations-oncall-procedures.json"),
        JSON.stringify({ test: "On-Call Procedures", timestamp: new Date().toISOString(), results, passed: results.every((r) => r.passed) }, null, 2)
      );
      process.exit(results.every((r) => r.passed) ? 0 : 1);
    })
    .catch((err) => {
      console.error("On-call procedures validation failed:", err);
      process.exit(1);
    });
}

export { runOncallProceduresValidation, OpsResult };
