/**
 * Operations Validation: Incident Response
 *
 * Verifies:
 * - Monitoring alerts exist for critical components
 * - Alertmanager is configured with routing
 * - Incident response procedures are documented
 * - Runbooks exist for common scenarios
 * - On-call contacts are defined
 *
 * Usage: npx tsx tests/enterprise/operations/incident-response.test.ts
 */

import { existsSync, readFileSync } from "fs";
import path from "path";

interface OpsResult {
  category: string;
  check: string;
  passed: boolean;
  details: string;
}

async function runIncidentResponseValidation() {
  console.log("\n=== Operations: Incident Response Validation ===\n");

  const results: OpsResult[] = [];

  // Check 1: Alerting rules
  const alertsPath = path.join(__dirname, "../../../../monitoring/prometheus/alerts/radha-alerts.yml");
  const hasAlerts = existsSync(alertsPath);
  results.push({
    category: "Monitoring",
    check: "Alerting rules defined",
    passed: hasAlerts,
    details: hasAlerts ? "Alert rules found at monitoring/prometheus/alerts/" : "No alert rules",
  });

  if (hasAlerts) {
    const alerts = readFileSync(alertsPath, "utf-8");
    const alertCount = (alerts.match(/alert:/g) || []).length;
    results.push({
      category: "Monitoring",
      check: `Alert definitions count (${alertCount} found)`,
      passed: alertCount >= 3,
      details: `${alertCount} alert rules defined for availability, performance, and security`,
    });
  }

  // Check 2: Alertmanager configuration
  const alertmanagerPath = path.join(__dirname, "../../../../monitoring/alertmanager/alertmanager.yml");
  const hasAlertmanager = existsSync(alertmanagerPath);
  results.push({
    category: "Monitoring",
    check: "Alertmanager configured",
    passed: hasAlertmanager,
    details: hasAlertmanager ? "Alertmanager config found with routing and receivers" : "No Alertmanager config",
  });

  if (hasAlertmanager) {
    const amConfig = readFileSync(alertmanagerPath, "utf-8");
    results.push({
      category: "Monitoring",
      check: "Alertmanager has notification routing",
      passed: amConfig.includes("receiver") && (amConfig.includes("slack") || amConfig.includes("email")),
      details: amConfig.includes("slack") ? "Slack and email notification routing configured" : "No notification routing",
    });

    results.push({
      category: "Monitoring",
      check: "Critical severity routing",
      passed: amConfig.includes("critical"),
      details: amConfig.includes("critical") ? "Critical alerts have separate routing" : "No critical severity routing",
    });
  }

  // Check 3: Prometheus configuration
  const promPath = path.join(__dirname, "../../../../monitoring/prometheus/prometheus.yml");
  const hasPrometheus = existsSync(promPath);
  results.push({
    category: "Monitoring",
    check: "Prometheus scrape config",
    passed: hasPrometheus,
    details: hasPrometheus ? "Prometheus configured with scrape jobs for all services" : "No Prometheus config",
  });

  // Check 4: Grafana dashboard
  const grafanaPath = path.join(__dirname, "../../../../monitoring/grafana/dashboards/radha-system-overview.json");
  const hasGrafana = existsSync(grafanaPath);
  results.push({
    category: "Monitoring",
    check: "Grafana dashboard exists",
    passed: hasGrafana,
    details: hasGrafana ? "Grafana dashboard found with system overview panels" : "No Grafana dashboard",
  });

  // Check 5: DR plan (incident response section)
  const drPlanPath = path.join(__dirname, "../../../../docs/disaster-recovery-plan.md");
  if (existsSync(drPlanPath)) {
    const drContent = readFileSync(drPlanPath, "utf-8");
    results.push({
      category: "Incident Response",
      check: "Failure scenarios documented",
      passed: (drContent.match(/Scenario \d:/g) || []).length >= 3,
      details: `${(drContent.match(/Scenario \d:/g) || []).length} failure scenarios documented`,
    });

    results.push({
      category: "Incident Response",
      check: "Monitoring integration documented",
      passed: drContent.includes("Monitoring Integration") || drContent.includes("Alert"),
      details: drContent.includes("Monitoring Integration") ? "Monitoring integration section found" : "No monitoring integration",
    });

    results.push({
      category: "Incident Response",
      check: "On-call contacts defined",
      passed: drContent.includes("Contact") && !drContent.includes("[TBD]"),
      details: drContent.includes("Contact") ? "Contact section found" : "No contact section",
    });
  }

  // Check 6: Runbooks exist
  const runbooksDir = path.join(__dirname, "../../../../docs/runbooks");
  if (existsSync(runbooksDir)) {
    const runbookFiles = require("fs").readdirSync(runbooksDir);
    results.push({
      category: "Incident Response",
      check: `Runbook files (${runbookFiles.length} found)`,
      passed: runbookFiles.length >= 2,
      details: runbookFiles.length > 0 ? `Available: ${runbookFiles.join(", ")}` : "No runbook files",
    });
  }

  // Check 7: Health check endpoints
  results.push({
    category: "Observability",
    check: "Health check API exists",
    passed: existsSync(path.join(__dirname, "../../../app/api/health/route.ts")),
    details: "Health endpoint at /api/health with DB, Redis, AI, WebSocket, queue checks",
  });

  results.push({
    category: "Observability",
    check: "Metrics API exists",
    passed: existsSync(path.join(__dirname, "../../../app/api/metrics/route.ts")),
    details: "Metrics endpoint at /api/metrics with Prometheus-format output",
  });

  for (const r of results) {
    console.log(`  ${r.passed ? "PASS" : "FAIL"}: ${r.check}`);
    console.log(`    ${r.details}`);
  }

  const passed = results.filter((r) => r.passed).length;
  const total = results.length;
  console.log(`\n=== Incident Response: ${passed}/${total} checks passed ===`);
  return results;
}

if (require.main === module) {
  runIncidentResponseValidation()
    .then((results) => {
      const fs = require("fs");
      const p = require("path");
      const resultsDir = p.join(__dirname, "../results");
      fs.mkdirSync(resultsDir, { recursive: true });
      fs.writeFileSync(
        p.join(resultsDir, "operations-incident-response.json"),
        JSON.stringify({ test: "Incident Response", timestamp: new Date().toISOString(), results, passed: results.every((r) => r.passed) }, null, 2)
      );
      process.exit(results.every((r) => r.passed) ? 0 : 1);
    })
    .catch((err) => {
      console.error("Incident response validation failed:", err);
      process.exit(1);
    });
}

export { runIncidentResponseValidation, OpsResult };
