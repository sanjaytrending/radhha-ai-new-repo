/**
 * Security Validation: Container Scan
 *
 * Validates Docker container security:
 * - Non-root user in Dockerfiles
 * - Multi-stage builds for smaller attack surface
 * - No unnecessary ports in docker-compose.prod.yml
 * - Read-only root filesystem where possible
 * - No hardcoded secrets in Docker config files
 * - Specific version tags (not `latest`)
 * - HEALTHCHECK defined
 *
 * Usage: npx tsx tests/enterprise/security/container-scan.test.ts
 */

import { existsSync, readFileSync } from "fs";
import path from "path";

interface SecurityResult {
  category: string;
  check: string;
  passed: boolean;
  details: string;
  severity: "critical" | "high" | "medium" | "low";
}

const REPO_ROOT = path.join(__dirname, "../../../../");

async function checkNonRootUser(): Promise<SecurityResult> {
  const dockerfiles = [
    { name: "web-app/Dockerfile", path: path.join(REPO_ROOT, "web-app/Dockerfile") },
    { name: "websocket-server/Dockerfile", path: path.join(REPO_ROOT, "websocket-server/Dockerfile") },
  ];
  const failures: string[] = [];

  for (const df of dockerfiles) {
    if (!existsSync(df.path)) {
      failures.push(`${df.name} not found`);
      continue;
    }
    const content = readFileSync(df.path, "utf-8");
    const userLines = content.match(/^USER\s+(\S+)/m);
    if (!userLines) {
      failures.push(`${df.name} has no USER directive`);
    } else {
      const user = userLines[1];
      if (user === "root" || user === "0") {
        failures.push(`${df.name} runs as root (USER ${user})`);
      }
    }
  }

  return {
    category: "Container",
    check: "Non-root user in Dockerfiles",
    passed: failures.length === 0,
    details: failures.length > 0 ? failures.join("; ") : "All Dockerfiles use non-root user",
    severity: "critical",
  };
}

async function checkMultiStageBuild(): Promise<SecurityResult> {
  const dockerfiles = [
    { name: "web-app/Dockerfile", path: path.join(REPO_ROOT, "web-app/Dockerfile") },
    { name: "websocket-server/Dockerfile", path: path.join(REPO_ROOT, "websocket-server/Dockerfile") },
  ];
  const failures: string[] = [];

  for (const df of dockerfiles) {
    if (!existsSync(df.path)) {
      failures.push(`${df.name} not found`);
      continue;
    }
    const content = readFileSync(df.path, "utf-8");
    const fromCount = (content.match(/^FROM\s+/gm) || []).length;
    if (fromCount < 2) {
      failures.push(`${df.name} has only ${fromCount} stage(s), expected multi-stage build`);
    }
  }

  return {
    category: "Container",
    check: "Multi-stage build",
    passed: failures.length === 0,
    details: failures.length > 0 ? failures.join("; ") : "All Dockerfiles use multi-stage builds",
    severity: "high",
  };
}

async function checkPortExposure(): Promise<SecurityResult> {
  const composePath = path.join(REPO_ROOT, "docker-compose.prod.yml");
  if (!existsSync(composePath)) {
    return {
      category: "Container",
      check: "No unnecessary host port exposure",
      passed: false,
      details: "docker-compose.prod.yml not found",
      severity: "high",
    };
  }

  const content = readFileSync(composePath, "utf-8");
  const portLines = content.match(/^\s+ports:/gm);
  const exposedServices: string[] = [];
  const lines = content.split("\n");
  let currentService = "";
  for (let i = 0; i < lines.length; i++) {
    const svcMatch = lines[i].match(/^\s{2}(\w[\w-]*):/);
    if (svcMatch) currentService = svcMatch[1];
    if (lines[i].includes("ports:") && currentService) {
      exposedServices.push(currentService);
    }
  }

  // nginx is the only service that should expose host ports
  const unexpected = exposedServices.filter((s) => s !== "nginx");

  return {
    category: "Container",
    check: "No unnecessary host port exposure",
    passed: unexpected.length === 0,
    details: unexpected.length > 0
      ? `Services with host port mapping (should only be nginx): ${unexpected.join(", ")}`
      : "Only nginx exposes host ports; all other services use internal expose",
    severity: "high",
  };
}

async function checkReadOnlyRootFs(): Promise<SecurityResult> {
  const composePath = path.join(REPO_ROOT, "docker-compose.prod.yml");
  if (!existsSync(composePath)) {
    return {
      category: "Container",
      check: "Read-only root filesystem",
      passed: false,
      details: "docker-compose.prod.yml not found",
      severity: "medium",
    };
  }

  const content = readFileSync(composePath, "utf-8");
  const hasReadOnly = content.includes("read_only") || content.includes("ReadonlyRootfs") || content.includes("readOnlyRootFilesystem");

  return {
    category: "Container",
    check: "Read-only root filesystem for app containers",
    passed: hasReadOnly,
    details: hasReadOnly
      ? "Read-only root filesystem configured on some containers"
      : "No read_only root filesystem found in docker-compose.prod.yml",
    severity: "medium",
  };
}

async function checkHardcodedSecrets(): Promise<SecurityResult> {
  const files = [
    { name: "Dockerfile (web-app)", path: path.join(REPO_ROOT, "web-app/Dockerfile") },
    { name: "Dockerfile (websocket)", path: path.join(REPO_ROOT, "websocket-server/Dockerfile") },
    { name: "docker-compose.prod.yml", path: path.join(REPO_ROOT, "docker-compose.prod.yml") },
    { name: "docker-compose.yml", path: path.join(REPO_ROOT, "docker-compose.yml") },
  ];
  const secretsFound: string[] = [];
  const secretPatterns = [
    /password\s*=\s*['"][^'"]+['"]/i,
    /secret\s*=\s*['"][^$][^'"]+['"]/i,
    /api[_-]key\s*=\s*['"][^$][^'"]+['"]/i,
  ];

  for (const file of files) {
    if (!existsSync(file.path)) continue;
    const content = readFileSync(file.path, "utf-8");
    for (const pattern of secretPatterns) {
      const matches = content.match(pattern);
      if (matches) {
        // Filter out env var references (${VAR} syntax) and obvious placeholders
        for (const m of matches) {
          if (m.includes("${") || m.includes("your_") || m.includes("placeholder") || m.includes("changeme") || m.includes("generate_")) continue;
          secretsFound.push(`${file.name}: ${m.substring(0, 60)}`);
        }
      }
    }
  }

  return {
    category: "Container",
    check: "No hardcoded secrets in Docker config",
    passed: secretsFound.length === 0,
    details: secretsFound.length > 0
      ? `Possible hardcoded secrets: ${secretsFound.join("; ")}`
      : "No hardcoded secrets detected in Docker configuration files",
    severity: "critical",
  };
}

async function checkVersionTags(): Promise<SecurityResult> {
  const files = [
    { name: "web-app/Dockerfile", path: path.join(REPO_ROOT, "web-app/Dockerfile") },
    { name: "websocket-server/Dockerfile", path: path.join(REPO_ROOT, "websocket-server/Dockerfile") },
    { name: "docker-compose.prod.yml", path: path.join(REPO_ROOT, "docker-compose.prod.yml") },
  ];
  const latestUsages: string[] = [];

  for (const file of files) {
    if (!existsSync(file.path)) continue;
    const content = readFileSync(file.path, "utf-8");
    const imageMatches = content.matchAll(/image:\s*(\S+)/gi);
    for (const match of imageMatches) {
      const image = match[1].replace(/['"]/g, "");
      if (image.endsWith(":latest") || image.endsWith(":stable") || !image.includes(":")) {
        latestUsages.push(`${file.name}: ${image}`);
      }
    }
  }

  return {
    category: "Container",
    check: "Specific version tags (no latest/stable)",
    passed: latestUsages.length === 0,
    details: latestUsages.length > 0
      ? `Images using non-specific tags: ${latestUsages.join("; ")}`
      : "All images use specific version tags",
    severity: "high",
  };
}

async function checkHealthcheck(): Promise<SecurityResult> {
  const dockerfiles = [
    { name: "web-app/Dockerfile", path: path.join(REPO_ROOT, "web-app/Dockerfile") },
    { name: "websocket-server/Dockerfile", path: path.join(REPO_ROOT, "websocket-server/Dockerfile") },
  ];
  const missingHealthcheck: string[] = [];

  for (const df of dockerfiles) {
    if (!existsSync(df.path)) {
      missingHealthcheck.push(`${df.name} not found`);
      continue;
    }
    const content = readFileSync(df.path, "utf-8");
    if (!content.includes("HEALTHCHECK")) {
      missingHealthcheck.push(`${df.name} missing HEALTHCHECK`);
    }
  }

  return {
    category: "Container",
    check: "HEALTHCHECK defined in Dockerfile",
    passed: missingHealthcheck.length === 0,
    details: missingHealthcheck.length > 0
      ? missingHealthcheck.join("; ") + " (healthchecks exist in docker-compose.yml)"
      : "HEALTHCHECK defined in all Dockerfiles",
    severity: "medium",
  };
}

async function runContainerScan() {
  console.log("\n=== Security Validation: Container Scan ===\n");

  const results: SecurityResult[] = [];

  console.log("Check 1: Non-root user...");
  const userResult = await checkNonRootUser();
  results.push(userResult);
  console.log(`  ${userResult.passed ? "PASS" : "FAIL"}: ${userResult.details}`);

  console.log("Check 2: Multi-stage build...");
  const multiResult = await checkMultiStageBuild();
  results.push(multiResult);
  console.log(`  ${multiResult.passed ? "PASS" : "FAIL"}: ${multiResult.details}`);

  console.log("Check 3: Port exposure...");
  const portResult = await checkPortExposure();
  results.push(portResult);
  console.log(`  ${portResult.passed ? "PASS" : "FAIL"}: ${portResult.details}`);

  console.log("Check 4: Read-only root filesystem...");
  const roResult = await checkReadOnlyRootFs();
  results.push(roResult);
  console.log(`  ${roResult.passed ? "PASS" : "FAIL"}: ${roResult.details}`);

  console.log("Check 5: Hardcoded secrets...");
  const secretResult = await checkHardcodedSecrets();
  results.push(secretResult);
  console.log(`  ${secretResult.passed ? "PASS" : "FAIL"}: ${secretResult.details}`);

  console.log("Check 6: Version tags...");
  const tagResult = await checkVersionTags();
  results.push(tagResult);
  console.log(`  ${tagResult.passed ? "PASS" : "FAIL"}: ${tagResult.details}`);

  console.log("Check 7: HEALTHCHECK...");
  const healthResult = await checkHealthcheck();
  results.push(healthResult);
  console.log(`  ${healthResult.passed ? "PASS" : "FAIL"}: ${healthResult.details}`);

  const passed = results.filter((r) => r.passed).length;
  const total = results.length;
  console.log(`\n=== Container Scan: ${passed}/${total} passed ===`);
  return results;
}

if (require.main === module) {
  runContainerScan()
    .then((results) => {
      const fs = require("fs");
      const p = require("path");
      const resultsDir = p.join(__dirname, "../results");
      fs.mkdirSync(resultsDir, { recursive: true });
      fs.writeFileSync(
        p.join(resultsDir, "security-container-scan.json"),
        JSON.stringify({ test: "Container Scan", timestamp: new Date().toISOString(), results, passed: results.every((r) => r.passed) }, null, 2)
      );
      process.exit(results.every((r) => r.passed) ? 0 : 1);
    })
    .catch((err) => {
      console.error("Container scan failed:", err);
      process.exit(1);
    });
}

export { runContainerScan, SecurityResult };
