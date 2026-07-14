/**
 * Security Validation: Secret Scanning
 *
 * Validates secret scanning infrastructure:
 * - Gitleaks configuration with custom rules
 * - .gitignore prevents secret file types
 * - No .env files committed to git
 * - No hardcoded secrets in source files
 * - CI workflow has secret scanning job
 * - Pre-commit hook or gitleaks configuration
 *
 * Usage: npx tsx tests/enterprise/security/secret-scanning.test.ts
 */

import { existsSync, readFileSync, readdirSync } from "fs";
import { execSync } from "child_process";
import path from "path";

interface SecurityResult {
  category: string;
  check: string;
  passed: boolean;
  details: string;
  severity: "critical" | "high" | "medium" | "low";
}

const REPO_ROOT = path.join(__dirname, "../../../../");

async function checkGitleaksConfig(): Promise<SecurityResult> {
  const gitleaksPath = path.join(REPO_ROOT, ".gitleaks.toml");
  if (!existsSync(gitleaksPath)) {
    return {
      category: "Secrets",
      check: "Gitleaks configuration exists",
      passed: false,
      details: ".gitleaks.toml not found",
      severity: "critical",
    };
  }

  const content = readFileSync(gitleaksPath, "utf-8");
  const ruleCount = (content.match(/\[\[rules\]\]/g) || []).length;
  const hasCustomRules = ruleCount > 0;
  const hasAllowlist = content.includes("[allowlist]");
  const hasExtendDefault = content.includes("useDefault = true");

  const details = [];
  if (hasCustomRules) details.push(`${ruleCount} custom rules`);
  if (hasAllowlist) details.push("allowlist configured");
  if (hasExtendDefault) details.push("extends default rules");

  return {
    category: "Secrets",
    check: "Gitleaks configuration",
    passed: hasCustomRules && hasAllowlist,
    details: details.length > 0 ? details.join("; ") : "Gitleaks config missing required sections",
    severity: "critical",
  };
}

async function checkGitignoreForSecrets(): Promise<SecurityResult> {
  const gitignoreFiles = [
    { name: "root", path: path.join(REPO_ROOT, ".gitignore") },
    { name: "web-app", path: path.join(REPO_ROOT, "web-app/.gitignore") },
    { name: "websocket-server", path: path.join(REPO_ROOT, "websocket-server/.gitignore") },
  ];
  const requiredPatterns = [".env", "*.key", "*.pem", "*.cert"];
  const gitignores: { file: string; patterns: string[] }[] = [];

  for (const gf of gitignoreFiles) {
    if (!existsSync(gf.path)) continue;
    const content = readFileSync(gf.path, "utf-8");
    const foundPatterns = requiredPatterns.filter((p) => content.includes(p));
    gitignores.push({ file: gf.name, patterns: foundPatterns });
  }

  const missing: string[] = [];
  for (const required of requiredPatterns) {
    const covered = gitignores.some((g) => g.patterns.includes(required));
    if (!covered) {
      missing.push(required);
    }
  }

  return {
    category: "Secrets",
    check: ".gitignore prevents secret file types",
    passed: missing.length === 0,
    details: missing.length > 0
      ? `Missing patterns in all .gitignore files: ${missing.join(", ")}`
      : `All required patterns (${requiredPatterns.join(", ")}) covered across .gitignore files`,
    severity: "high",
  };
}

async function checkCommittedEnvFiles(): Promise<SecurityResult> {
  try {
    const result = execSync("git ls-files '*.env' '.env'", {
      cwd: REPO_ROOT,
      encoding: "utf-8",
      stdio: "pipe",
    });
    const envFiles = result.trim().split("\n").filter(Boolean);

    return {
      category: "Secrets",
      check: "No .env files committed to git",
      passed: envFiles.length === 0,
      details: envFiles.length > 0
        ? `.env files tracked by git: ${envFiles.join(", ")}`
        : "No .env files are tracked by git",
      severity: "critical",
    };
  } catch {
    return {
      category: "Secrets",
      check: "No .env files committed to git",
      passed: false,
      details: "Could not run git ls-files (not a git repository or git not available)",
      severity: "critical",
    };
  }
}

async function checkHardcodedSecrets(): Promise<SecurityResult> {
  const searchPaths = [
    { dir: path.join(REPO_ROOT, "web-app/src"), name: "web-app/src" },
    { dir: path.join(REPO_ROOT, "websocket-server/src"), name: "websocket-server/src" },
  ];
  const placeholderPatterns = [
    { pattern: /your[_-][a-z]+/gi, label: "your_ placeholder" },
    { pattern: /CHANGE_ME/gi, label: "CHANGE_ME" },
    { pattern: /xxx[a-z]*/gi, label: "xxx placeholder" },
    { pattern: /placeholder/gi, label: "placeholder" },
    { pattern: /changeme/gi, label: "changeme" },
  ];
  const findings: string[] = [];

  for (const sp of searchPaths) {
    if (!existsSync(sp.dir)) continue;
    const walkDir = (dir: string): void => {
      let entries: string[];
      try {
        entries = readdirSync(dir, { withFileTypes: true });
      } catch {
        return;
      }
      for (const entry of entries) {
        if (entry.name.startsWith(".")) continue;
        if (entry.name === "node_modules") continue;
        if (entry.name === ".next") continue;
        const fullPath = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          walkDir(fullPath);
        } else if (entry.name.endsWith(".ts") || entry.name.endsWith(".tsx")) {
          try {
            const content = readFileSync(fullPath, "utf-8");
            for (const pp of placeholderPatterns) {
              const matches = content.match(pp.pattern);
              if (matches) {
                const filtered = matches.filter((m) => {
                  const line = content.split("\n").find((l) => l.includes(m));
                  // Ignore comments and test files
                  if (!line) return false;
                  if (line.trim().startsWith("//") || line.trim().startsWith("#") || line.trim().startsWith("*")) return false;
                  return true;
                });
                if (filtered.length > 0) {
                  const relPath = path.relative(REPO_ROOT, fullPath);
                  findings.push(`${relPath}: ${pp.label} (${filtered.length} match(es))`);
                  break;
                }
              }
            }
          } catch {
            // skip unreadable files
          }
        }
      }
    };
    walkDir(sp.dir);
  }

  return {
    category: "Secrets",
    check: "No hardcoded placeholder secrets in source files",
    passed: findings.length === 0,
    details: findings.length > 0
      ? `Placeholder secrets found: ${findings.slice(0, 10).join("; ")}`
      : "No placeholder secret patterns found in source files",
    severity: "high",
  };
}

async function checkCiSecretScanning(): Promise<SecurityResult> {
  const workflowDirs = [
    path.join(REPO_ROOT, ".github/workflows"),
    path.join(REPO_ROOT, ".github/actions"),
  ];
  let hasSecretScanJob = false;
  let workflowFiles: string[] = [];

  for (const wd of workflowDirs) {
    if (!existsSync(wd)) continue;
    const files = readdirSync(wd).filter((f) => f.endsWith(".yml") || f.endsWith(".yaml"));
    workflowFiles.push(...files.map((f) => path.join(wd, f)));
  }

  for (const wf of workflowFiles) {
    const content = readFileSync(wf, "utf-8");
    if (content.includes("gitleaks") || content.includes("secret") || content.includes("trufflehog") || content.includes("secretscanner")) {
      hasSecretScanJob = true;
      break;
    }
  }

  return {
    category: "Secrets",
    check: "CI workflow has secret scanning job",
    passed: hasSecretScanJob,
    details: hasSecretScanJob
      ? "CI secret scanning job found"
      : workflowFiles.length === 0
        ? "No CI workflow directory found (.github/workflows)"
        : `No secret scanning job in ${workflowFiles.length} workflow file(s)`,
    severity: "high",
  };
}

async function checkPrecommitHook(): Promise<SecurityResult> {
  const hookPaths = [
    path.join(REPO_ROOT, ".husky/pre-commit"),
    path.join(REPO_ROOT, ".husky/pre-commit.js"),
    path.join(REPO_ROOT, ".pre-commit-config.yaml"),
    path.join(REPO_ROOT, "lefthook.yml"),
    path.join(REPO_ROOT, "lefthook.yaml"),
  ];
  const existingHooks: string[] = [];

  for (const hp of hookPaths) {
    if (existsSync(hp)) {
      const content = readFileSync(hp, "utf-8");
      if (content.includes("gitleaks") || content.includes("secret")) {
        existingHooks.push(`${path.basename(hp)} (with secret scanning)`);
      } else {
        existingHooks.push(path.basename(hp));
      }
    }
  }

  const hasSecretScanning = existingHooks.some((h) => h.includes("secret scanning"));

  return {
    category: "Secrets",
    check: "Pre-commit hook or gitleaks integration",
    passed: hasSecretScanning,
    details: existingHooks.length > 0
      ? `Hooks found: ${existingHooks.join(", ")}`
      : "No pre-commit hooks or gitleaks integration found",
    severity: "medium",
  };
}

async function runSecretScanning() {
  console.log("\n=== Security Validation: Secret Scanning ===\n");

  const results: SecurityResult[] = [];

  console.log("Check 1: Gitleaks configuration...");
  const gitleaksResult = await checkGitleaksConfig();
  results.push(gitleaksResult);
  console.log(`  ${gitleaksResult.passed ? "PASS" : "FAIL"}: ${gitleaksResult.details}`);

  console.log("Check 2: .gitignore secret patterns...");
  const gitignoreResult = await checkGitignoreForSecrets();
  results.push(gitignoreResult);
  console.log(`  ${gitignoreResult.passed ? "PASS" : "FAIL"}: ${gitignoreResult.details}`);

  console.log("Check 3: Committed .env files...");
  const envResult = await checkCommittedEnvFiles();
  results.push(envResult);
  console.log(`  ${envResult.passed ? "PASS" : "FAIL"}: ${envResult.details}`);

  console.log("Check 4: Hardcoded placeholder secrets...");
  const placeholderResult = await checkHardcodedSecrets();
  results.push(placeholderResult);
  console.log(`  ${placeholderResult.passed ? "PASS" : "FAIL"}: ${placeholderResult.details}`);

  console.log("Check 5: CI secret scanning...");
  const ciResult = await checkCiSecretScanning();
  results.push(ciResult);
  console.log(`  ${ciResult.passed ? "PASS" : "FAIL"}: ${ciResult.details}`);

  console.log("Check 6: Pre-commit hooks...");
  const hookResult = await checkPrecommitHook();
  results.push(hookResult);
  console.log(`  ${hookResult.passed ? "PASS" : "FAIL"}: ${hookResult.details}`);

  const passed = results.filter((r) => r.passed).length;
  const total = results.length;
  console.log(`\n=== Secret Scanning: ${passed}/${total} passed ===`);
  return results;
}

if (require.main === module) {
  runSecretScanning()
    .then((results) => {
      const fs = require("fs");
      const p = require("path");
      const resultsDir = p.join(__dirname, "../results");
      fs.mkdirSync(resultsDir, { recursive: true });
      fs.writeFileSync(
        p.join(resultsDir, "security-secret-scanning.json"),
        JSON.stringify({ test: "Secret Scanning", timestamp: new Date().toISOString(), results, passed: results.every((r) => r.passed) }, null, 2)
      );
      process.exit(results.every((r) => r.passed) ? 0 : 1);
    })
    .catch((err) => {
      console.error("Secret scanning failed:", err);
      process.exit(1);
    });
}

export { runSecretScanning, SecurityResult };
