/**
 * Enterprise Certification Report Runner
 *
 * Generates the comprehensive certification report by reading all
 * test result files from ../results/ and producing:
 *   - certification-report.json (structured data)
 *   - certification-report.md  (human-readable formatted report)
 *
 * Usage: npx tsx tests/enterprise/certification/runner.ts
 */

import { generateAndSave } from "./report-generator";

async function run() {
  console.log("=== Enterprise Certification Report Generator ===\n");

  const report = await generateAndSave();

  console.log(`\n=== Certification Complete ===`);
  console.log(`Overall Score: ${report.scores.overall}/100`);

  const dimensions = [
    ["Performance", report.scores.performance],
    ["Security", report.scores.security],
    ["Scalability", report.scores.scalability],
    ["Reliability", report.scores.reliability],
    ["Compliance", report.scores.compliance],
    ["AI Quality", report.scores.aiQuality],
    ["Operational Readiness", report.scores.operationalReadiness],
  ] as const;

  console.log(`\nDimension Scores:`);
  for (const [name, score] of dimensions) {
    const bar = "█".repeat(Math.round(score / 5)) + "░".repeat(20 - Math.round(score / 5));
    console.log(`  ${name.padEnd(22)} ${bar} ${score.toFixed(1)}%`);
  }

  const totalPassed = Object.values(report.moduleResults).reduce((a, m) => a + m.passed, 0);
  const totalTests = Object.values(report.moduleResults).reduce((a, m) => a + m.totalTests, 0);
  const totalRisks = report.remainingRisks.length;
  const criticalRisks = report.remainingRisks.filter((r) => r.severity === "critical").length;

  console.log(`\nSummary:`);
  console.log(`  Tests:     ${totalPassed}/${totalTests} passed`);
  console.log(`  Risks:     ${totalRisks} (${criticalRisks} critical)`);

  process.exit(0);
}

run().catch((err) => {
  console.error("Certification runner failed:", err);
  process.exit(1);
});
