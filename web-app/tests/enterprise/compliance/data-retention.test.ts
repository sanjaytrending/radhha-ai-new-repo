/**
 * Compliance Validation: Data Retention
 *
 * Validates data retention policies:
 * - Data retention module exists with retention logic
 * - Retention policies for: AI logs, audit logs, conversations, guests
 * - Cleanup/expiry jobs exist
 * - Configurable retention periods
 * - Per-hotel retention configuration
 *
 * Usage: npx tsx tests/enterprise/compliance/data-retention.test.ts
 */

import { existsSync, readFileSync, readdirSync } from "fs";
import path from "path";

interface ComplianceResult {
  category: string;
  check: string;
  passed: boolean;
  details: string;
  regulation: string;
}

async function runDataRetentionValidation() {
  console.log("\n=== Compliance Validation: Data Retention ===\n");

  const results: ComplianceResult[] = [];
  const retentionPath = path.join(__dirname, "../../../lib/security/data-retention.ts");
  const hasRetention = existsSync(retentionPath);

  // Check 1: Data retention module exists
  results.push({
    category: "Data Retention",
    check: "Data retention module exists with retention logic",
    passed: hasRetention,
    details: hasRetention ? "data-retention.ts found" : "No data retention module",
    regulation: "GDPR Art. 5(1)(e)",
  });

  if (hasRetention) {
    const retentionContent = readFileSync(retentionPath, "utf-8");

    // Check 2: Retention policies for AI logs
    results.push({
      category: "Data Retention",
      check: "Retention policy exists for AI logs",
      passed: retentionContent.includes("ai_token_logs"),
      details: retentionContent.includes("ai_token_logs") ? "AI token log retention found" : "No AI log retention",
      regulation: "GDPR Art. 5(1)(e)",
    });

    // Check 3: Retention policy for audit logs
    results.push({
      category: "Data Retention",
      check: "Retention policy exists for audit logs",
      passed: retentionContent.includes("audit_log") || retentionContent.includes("audit_logs"),
      details: retentionContent.includes("audit_log") ? "Audit log retention policy found" : "No audit log retention",
      regulation: "GDPR Art. 5(1)(e)",
    });

    // Check 4: Retention policy for conversations
    results.push({
      category: "Data Retention",
      check: "Retention policy exists for conversations",
      passed: retentionContent.includes("conversation_archive_days") || retentionContent.includes("messages"),
      details: retentionContent.includes("conversation_archive_days") ? "Conversation archive policy found" : "No conversation retention",
      regulation: "GDPR Art. 5(1)(e)",
    });

    // Check 5: Retention policy for guests
    results.push({
      category: "Data Retention",
      check: "Retention/Anonymization policy exists for guests",
      passed: retentionContent.includes("guest_anonymize_days") || retentionContent.includes("Anonymous Guest"),
      details: retentionContent.includes("guest_anonymize_days") ? "Guest anonymization policy found" : "No guest retention policy",
      regulation: "GDPR Art. 5(1)(e)",
    });

    // Check 6: Configurable retention periods
    results.push({
      category: "Data Retention",
      check: "Configurable retention periods (DEFAULT_RETENTION_DAYS)",
      passed: retentionContent.includes("DEFAULT_RETENTION_DAYS"),
      details: retentionContent.includes("DEFAULT_RETENTION_DAYS") ? "Configurable retention via DEFAULT_RETENTION_DAYS" : "No configurable retention periods",
      regulation: "GDPR Art. 5(1)(e)",
    });

    // Check 7: Per-hotel retention configuration
    results.push({
      category: "Data Retention",
      check: "Per-hotel retention configuration (hotelId parameter)",
      passed: retentionContent.includes("hotelId") || retentionContent.includes("hotel_id"),
      details: retentionContent.includes("hotelId") ? "Per-hotel retention via hotelId parameter" : "No per-hotel configuration",
      regulation: "GDPR Art. 5(1)(e)",
    });
  }

  // Check 8: Cleanup/expiry jobs (cron/scheduled tasks)
  const cronPatterns = ["cron", "scheduled", "interval", "every"];

  // Check web-app for cron/schedule usage in Trigger.dev tasks
  const triggerDir = path.join(__dirname, "../../../trigger");
  const tasksDir = path.join(__dirname, "../../../lib/tasks");
  const appDir = path.join(__dirname, "../../../app");

  let hasScheduledTask = false;
  let scheduledSource = "";

  for (const dir of [triggerDir, tasksDir]) {
    if (existsSync(dir)) {
      const files = readdirSync(dir, { recursive: true }).filter((f) => typeof f === "string" && f.endsWith(".ts"));
      for (const file of files) {
        const content = readFileSync(path.join(dir, file), "utf-8");
        if (cronPatterns.some((p) => content.includes(p))) {
          hasScheduledTask = true;
          scheduledSource = file;
          break;
        }
      }
    }
    if (hasScheduledTask) break;
  }

  results.push({
    category: "Data Retention",
    check: "Cleanup/expiry scheduled jobs exist",
    passed: hasScheduledTask,
    details: hasScheduledTask ? `Scheduled/interval task found in ${scheduledSource}` : "No scheduled cleanup tasks found. Consider adding a Trigger.dev scheduled task for applyRetentionPolicy()",
    regulation: "GDPR Art. 5(1)(e)",
  });

  for (const r of results) {
    console.log(`  ${r.passed ? "PASS" : "FAIL"} [${r.regulation}] ${r.check}`);
    console.log(`    ${r.details}`);
  }

  const passed = results.filter((r) => r.passed).length;
  const total = results.length;
  console.log(`\n=== Data Retention: ${passed}/${total} checks passed ===`);
  return results;
}

if (require.main === module) {
  runDataRetentionValidation()
    .then((results) => {
      const fs = require("fs");
      const p = require("path");
      const resultsDir = p.join(__dirname, "../results");
      fs.mkdirSync(resultsDir, { recursive: true });
      fs.writeFileSync(
        p.join(resultsDir, "compliance-data-retention.json"),
        JSON.stringify({ test: "Data Retention", timestamp: new Date().toISOString(), results, passed: results.every((r) => r.passed) }, null, 2)
      );
      process.exit(results.every((r) => r.passed) ? 0 : 1);
    })
    .catch((err) => {
      console.error("Data retention validation failed:", err);
      process.exit(1);
    });
}

export { runDataRetentionValidation, ComplianceResult };
