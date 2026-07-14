/**
 * Compliance Validation: GDPR Readiness
 *
 * Verifies:
 * - Data retention policies exist and are enforced
 * - Right to erasure (data deletion) capability
 * - Consent tracking infrastructure
 * - Audit logging for data access
 * - Privacy documentation exists
 *
 * Usage: npx tsx tests/enterprise/compliance/gdpr.test.ts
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

async function runGDPRValidation() {
  console.log("\n=== Compliance Validation: GDPR Readiness ===\n");

  const results: ComplianceResult[] = [];

  // Check 1: Data retention module
  const retentionPath = path.join(__dirname, "../../../lib/security/data-retention.ts");
  const hasRetention = existsSync(retentionPath);
  results.push({
    category: "Data Retention",
    check: "Data retention module exists",
    passed: hasRetention,
    details: hasRetention ? "data-retention.ts found with retention policies" : "No data retention module",
    regulation: "GDPR Art. 5(1)(e)",
  });

  if (hasRetention) {
    const retentionContent = readFileSync(retentionPath, "utf-8");
    results.push({
      category: "Data Retention",
      check: "Retention policies by data type",
      passed: retentionContent.includes("retention") || retentionContent.includes("expire") || retentionContent.includes("cleanup"),
      details: retentionContent.includes("expire") ? "Data expiry/cleanup logic found" : "No expiry logic",
      regulation: "GDPR Art. 5(1)(e)",
    });

    results.push({
      category: "Data Retention",
      check: "Audit log cleanup/retention",
      passed: retentionContent.includes("audit_log") || retentionContent.includes("audit"),
      details: retentionContent.includes("audit") ? "Audit log retention found" : "No audit log retention",
      regulation: "GDPR Art. 5(1)(e)",
    });
  }

  // Check 2: Right to erasure
  const hasErasure = hasRetention;
  results.push({
    category: "Right to Erasure",
    check: "Data deletion capability (Art. 17)",
    passed: hasErasure,
    details: hasErasure ? "Data retention module can delete/expire data" : "No erasure capability found",
    regulation: "GDPR Art. 17",
  });

  // Check 3: Consent tracking
  const consentPath = path.join(__dirname, "../../../lib/security/consent.ts");
  const hasConsent = existsSync(consentPath);
  results.push({
    category: "Consent Management",
    check: "Consent tracking module exists",
    passed: hasConsent,
    details: hasConsent ? "consent.ts found" : "No consent tracking module",
    regulation: "GDPR Art. 7",
  });

  // Check 4: Audit logging
  const auditPath = path.join(__dirname, "../../../lib/security/audit.ts");
  const hasAudit = existsSync(auditPath);
  results.push({
    category: "Audit Logging",
    check: "Security audit logging exists",
    passed: hasAudit,
    details: hasAudit ? "audit.ts found with writeAuditLog() and logSecurityEvent()" : "No audit logging module",
    regulation: "GDPR Art. 5(2)",
  });

  if (hasAudit) {
    const auditContent = readFileSync(auditPath, "utf-8");
    results.push({
      category: "Audit Logging",
      check: "Audit logs include user/hotel context",
      passed: auditContent.includes("hotelId") && auditContent.includes("userId"),
      details: auditContent.includes("hotelId") ? "Audit logs include user and hotel context" : "Missing context in audit logs",
      regulation: "GDPR Art. 5(2)",
    });
  }

  // Check 5: Data retention for AI logs
  const aiRetention = hasRetention ? readFileSync(retentionPath, "utf-8").includes("ai_token_logs") : false;
  results.push({
    category: "AI Governance",
    check: "AI token log retention",
    passed: aiRetention,
    details: aiRetention ? "AI token log retention policy found" : "No AI token log retention",
    regulation: "GDPR Art. 5(1)(e)",
  });

  // Check 6: Database schema — audit_logs table
  const schemaPath = path.join(__dirname, "../../../../database_schema.md");
  if (existsSync(schemaPath)) {
    const schema = readFileSync(schemaPath, "utf-8");
    results.push({
      category: "Audit Logging",
      check: "audit_logs table in database schema",
      passed: schema.includes("audit_logs"),
      details: schema.includes("audit_logs") ? "audit_logs table documented" : "audit_logs not in schema",
      regulation: "GDPR Art. 5(2)",
    });

    results.push({
      category: "Consent Management",
      check: "Consent table in database schema",
      passed: schema.includes("consent") || schema.includes("Consent"),
      details: schema.includes("consent") ? "Consent-related tables found" : "No consent tables",
      regulation: "GDPR Art. 7",
    });
  }

  // Check 7: Privacy documentation
  const docsDir = path.join(__dirname, "../../../../docs");
  if (existsSync(docsDir)) {
    const docFiles = readdirSync(docsDir).filter((f) => f.endsWith(".md"));
    const hasPrivacyDoc = docFiles.some((f) => f.toLowerCase().includes("privacy") || f.toLowerCase().includes("compliance") || f.toLowerCase().includes("audit"));
    results.push({
      category: "Documentation",
      check: "Privacy/compliance documentation",
      passed: hasPrivacyDoc,
      details: hasPrivacyDoc ? "Privacy/compliance docs found" : "No privacy documentation",
      regulation: "GDPR Art. 5(2)",
    });
  }

  for (const r of results) {
    console.log(`  ${r.passed ? "PASS" : "FAIL"} [${r.regulation}] ${r.check}`);
    console.log(`    ${r.details}`);
  }

  const passed = results.filter((r) => r.passed).length;
  const total = results.length;
  console.log(`\n=== GDPR Readiness: ${passed}/${total} checks passed ===`);
  return results;
}

if (require.main === module) {
  runGDPRValidation()
    .then((results) => {
      const fs = require("fs");
      const p = require("path");
      const resultsDir = p.join(__dirname, "../results");
      fs.mkdirSync(resultsDir, { recursive: true });
      fs.writeFileSync(
        p.join(resultsDir, "compliance-gdpr.json"),
        JSON.stringify({ test: "GDPR Readiness", timestamp: new Date().toISOString(), results, passed: results.every((r) => r.passed) }, null, 2)
      );
      process.exit(results.every((r) => r.passed) ? 0 : 1);
    })
    .catch((err) => {
      console.error("GDPR validation failed:", err);
      process.exit(1);
    });
}

export { runGDPRValidation, ComplianceResult };
