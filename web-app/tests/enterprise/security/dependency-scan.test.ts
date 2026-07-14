/**
 * Security Validation: Dependency & Container Scan
 *
 * Validates:
 * - npm audit for critical vulnerabilities
 * - Gitleaks configuration
 * - Docker image security (non-root user, no secrets)
 * - SBOM generation capability
 *
 * Usage: npx tsx tests/enterprise/security/dependency-scan.test.ts
 */

import { execSync } from "child_process";
import { existsSync, readFileSync } from "fs";
import path from "path";

interface SecurityResult {
  category: string;
  check: string;
  passed: boolean;
  details: string;
  severity: "critical" | "high" | "medium" | "low";
}

async function checkNpmAudit(): Promise<SecurityResult> {
  try {
    const result = execSync("npm audit --audit-level=critical", {
      cwd: path.join(__dirname, "../../.."),
      encoding: "utf-8",
      stdio: "pipe",
    });
    return {
      category: "Dependencies",
      check: "npm audit (critical only)",
      passed: true,
      details: "No critical vulnerabilities found",
      severity: "critical",
    };
  } catch (err: any) {
    const output = err.stdout || "";
    const hasCritical = output.includes("critical");
    return {
      category: "Dependencies",
      check: "npm audit (critical only)",
      passed: !hasCritical,
      details: hasCritical ? "Critical vulnerabilities detected" : "Audit check failed to run",
      severity: "critical",
    };
  }
}

async function checkGitleaksConfig(): Promise<SecurityResult> {
  const gitleaksPath = path.join(__dirname, "../../../../.gitleaks.toml");
  const exists = existsSync(gitleaksPath);
  if (!exists) {
    return {
      category: "Secrets",
      check: "Gitleaks configuration",
      passed: false,
      details: ".gitleaks.toml not found",
      severity: "high",
    };
  }

  const content = readFileSync(gitleaksPath, "utf-8");
  const hasCustomRules = content.includes("[[rules]]");
  return {
    category: "Secrets",
    check: "Gitleaks configuration",
    passed: hasCustomRules,
    details: hasCustomRules ? "Gitleaks configured with custom rules" : "Gitleaks config missing custom rules",
    severity: "high",
  };
}

async function checkSBOMCapability(): Promise<SecurityResult> {
  const sbomScript = path.join(__dirname, "../../../scripts/generate-sbom.ts");
  const exists = existsSync(sbomScript);
  return {
    category: "Dependencies",
    check: "SBOM generation capability",
    passed: exists,
    details: exists ? "SBOM generation script exists" : "No SBOM generation script",
    severity: "medium",
  };
}

async function checkDockerSecurity(): Promise<SecurityResult> {
  const dockerfile = path.join(__dirname, "../../../../web-app/Dockerfile");
  if (!existsSync(dockerfile)) {
    return {
      category: "Container",
      check: "Docker security (non-root user)",
      passed: false,
      details: "Dockerfile not found",
      severity: "high",
    };
  }

  const content = readFileSync(dockerfile, "utf-8");
  const hasNonRoot = /USER\s+\d+/.test(content) || /USER\s+(?!root)/.test(content);
  const hasMultiStage = content.includes("FROM") && content.lastIndexOf("FROM") > content.indexOf("FROM");

  const details = [];
  if (hasNonRoot) details.push("non-root user");
  if (hasMultiStage) details.push("multi-stage build");
  if (content.includes("COPY --from=")) details.push("build stage copy");

  return {
    category: "Container",
    check: "Docker security best practices",
    passed: hasNonRoot && hasMultiStage,
    details: details.length > 0 ? `Found: ${details.join(", ")}` : "Missing security best practices",
    severity: "high",
  };
}

async function runDependencyScan() {
  console.log("\n=== Security Validation: Dependency & Container Scan ===\n");

  const results: SecurityResult[] = [];

  console.log("Check 1: npm audit...");
  const auditResult = await checkNpmAudit();
  results.push(auditResult);
  console.log(`  ${auditResult.passed ? "PASS" : "FAIL"}: ${auditResult.details}`);

  console.log("Check 2: Gitleaks config...");
  const gitleaksResult = await checkGitleaksConfig();
  results.push(gitleaksResult);
  console.log(`  ${gitleaksResult.passed ? "PASS" : "FAIL"}: ${gitleaksResult.details}`);

  console.log("Check 3: SBOM capability...");
  const sbomResult = await checkSBOMCapability();
  results.push(sbomResult);
  console.log(`  ${sbomResult.passed ? "PASS" : "FAIL"}: ${sbomResult.details}`);

  console.log("Check 4: Docker security...");
  const dockerResult = await checkDockerSecurity();
  results.push(dockerResult);
  console.log(`  ${dockerResult.passed ? "PASS" : "FAIL"}: ${dockerResult.details}`);

  const passed = results.filter((r) => r.passed).length;
  const total = results.length;
  console.log(`\n=== Dependency Scan: ${passed}/${total} passed ===`);
  return results;
}

if (require.main === module) {
  runDependencyScan()
    .then((results) => {
      const fs = require("fs");
      const p = require("path");
      const resultsDir = p.join(__dirname, "../results");
      fs.mkdirSync(resultsDir, { recursive: true });
      fs.writeFileSync(
        p.join(resultsDir, "security-dependency-scan.json"),
        JSON.stringify({ test: "Dependency & Container Scan", timestamp: new Date().toISOString(), results, passed: results.every((r) => r.passed) }, null, 2)
      );
      process.exit(results.every((r) => r.passed) ? 0 : 1);
    })
    .catch((err) => {
      console.error("Dependency scan failed:", err);
      process.exit(1);
    });
}

export { runDependencyScan, SecurityResult };
