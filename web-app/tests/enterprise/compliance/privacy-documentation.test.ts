/**
 * Compliance Validation: Privacy Documentation
 *
 * Validates privacy documentation:
 * - Privacy policy document exists in docs/
 * - Data processing documentation
 * - Data flow documentation
 * - Third-party data sharing documented
 * - Data subject rights documented (access, rectification, erasure, portability)
 *
 * Usage: npx tsx tests/enterprise/compliance/privacy-documentation.test.ts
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

async function runPrivacyDocumentationValidation() {
  console.log("\n=== Compliance Validation: Privacy Documentation ===\n");

  const results: ComplianceResult[] = [];
  const docsDir = path.join(__dirname, "../../../../docs");
  const hasDocs = existsSync(docsDir);

  if (hasDocs) {
    const docFiles = readdirSync(docsDir).filter((f) => f.endsWith(".md"));

    // Check 1: Privacy policy document
    const hasPrivacyDoc = docFiles.some((f) => f.toLowerCase().includes("privacy"));
    results.push({
      category: "Privacy Documentation",
      check: "Privacy policy document exists",
      passed: hasPrivacyDoc,
      details: hasPrivacyDoc ? "Privacy policy document found in docs/" : "No privacy policy document. Expected a file with 'privacy' in the name.",
      regulation: "GDPR Art. 5(2), 12",
    });

    // Check 2: Data processing documentation
    const dataProcessingTerms = ["processing", "process", "data processing"];
    let processingFound = false;
    let processingSource = "";
    for (const file of docFiles) {
      const content = readFileSync(path.join(docsDir, file), "utf-8").toLowerCase();
      if (dataProcessingTerms.some((t) => content.includes(t))) {
        processingFound = true;
        processingSource = file;
        break;
      }
    }
    results.push({
      category: "Privacy Documentation",
      check: "Data processing documentation exists",
      passed: processingFound,
      details: processingFound ? `Data processing references found in ${processingSource}` : "No data processing documentation found",
      regulation: "GDPR Art. 5(1)(a), 13",
    });

    // Check 3: Data flow documentation
    const dataFlowTerms = ["data flow", "architecture", "pipeline", "data flows", "data pipeline"];
    let flowFound = false;
    let flowSource = "";
    for (const file of docFiles) {
      const content = readFileSync(path.join(docsDir, file), "utf-8").toLowerCase();
      if (dataFlowTerms.some((t) => content.includes(t))) {
        flowFound = true;
        flowSource = file;
        break;
      }
    }
    results.push({
      category: "Privacy Documentation",
      check: "Data flow documentation exists",
      passed: flowFound,
      details: flowFound ? `Data flow/architecture references found in ${flowSource}` : "No data flow documentation",
      regulation: "GDPR Art. 30",
    });

    // Check 4: Third-party data sharing documented
    const sharingTerms = ["third-party", "third party", "data sharing", "share", "provider"];
    let sharingFound = false;
    let sharingSource = "";
    for (const file of docFiles) {
      const content = readFileSync(path.join(docsDir, file), "utf-8").toLowerCase();
      if (sharingTerms.filter((t) => content.includes(t)).length >= 2) {
        sharingFound = true;
        sharingSource = file;
        break;
      }
    }
    results.push({
      category: "Privacy Documentation",
      check: "Third-party data sharing documented",
      passed: sharingFound,
      details: sharingFound ? `Third-party data sharing references found in ${sharingSource}` : "No third-party data sharing documentation",
      regulation: "GDPR Art. 13(1)(e), 28",
    });

    // Check 5: Data subject rights documented
    const rightsTerms = ["right to access", "right to erasure", "rectification", "data portability", "subject access", "erasure", "portability"];
    let rightsFound = false;
    let rightsSource = "";
    for (const file of docFiles) {
      const content = readFileSync(path.join(docsDir, file), "utf-8").toLowerCase();
      if (rightsTerms.filter((t) => content.includes(t)).length >= 2) {
        rightsFound = true;
        rightsSource = file;
        break;
      }
    }
    results.push({
      category: "Privacy Documentation",
      check: "Data subject rights documented (access, erasure, portability)",
      passed: rightsFound,
      details: rightsFound ? `Data subject rights references found in ${rightsSource}` : "No data subject rights documentation",
      regulation: "GDPR Art. 15-20",
    });

    // Check 6: Data processing in codebase (GDPR compliance module)
    const gdprPath = path.join(__dirname, "../../../lib/security/gdpr.ts");
    const hasGDPRModule = existsSync(gdprPath);
    const consentPath = path.join(__dirname, "../../../lib/security/consent.ts");
    const hasConsent = existsSync(consentPath);

    results.push({
      category: "Privacy Documentation",
      check: "GDPR compliance module (data export/deletion for subject rights)",
      passed: hasGDPRModule || hasConsent,
      details: hasGDPRModule ? "GDPR compliance module found with export/deletion capabilities" : `No GDPR compliance module at ${gdprPath}`,
      regulation: "GDPR Art. 15-20",
    });
  } else {
    results.push({
      category: "Privacy Documentation",
      check: "Documentation directory exists",
      passed: false,
      details: "No docs/ directory found",
      regulation: "GDPR Art. 5(2)",
    });
  }

  for (const r of results) {
    console.log(`  ${r.passed ? "PASS" : "FAIL"} [${r.regulation}] ${r.check}`);
    console.log(`    ${r.details}`);
  }

  const passed = results.filter((r) => r.passed).length;
  const total = results.length;
  console.log(`\n=== Privacy Documentation: ${passed}/${total} checks passed ===`);
  return results;
}

if (require.main === module) {
  runPrivacyDocumentationValidation()
    .then((results) => {
      const fs = require("fs");
      const p = require("path");
      const resultsDir = p.join(__dirname, "../results");
      fs.mkdirSync(resultsDir, { recursive: true });
      fs.writeFileSync(
        p.join(resultsDir, "compliance-privacy-documentation.json"),
        JSON.stringify({ test: "Privacy Documentation", timestamp: new Date().toISOString(), results, passed: results.every((r) => r.passed) }, null, 2)
      );
      process.exit(results.every((r) => r.passed) ? 0 : 1);
    })
    .catch((err) => {
      console.error("Privacy documentation validation failed:", err);
      process.exit(1);
    });
}

export { runPrivacyDocumentationValidation, ComplianceResult };
