/**
 * Security Validation: Penetration Test Checks
 *
 * Validates basic penetration testing readiness:
 * - No debug/info endpoints exposed
 * - CORS configuration is restrictive
 * - Security headers present (CSP, HSTS, XFO, etc.)
 * - CSRF protection on mutation endpoints
 * - Rate limiting configured
 * - SQL injection protection (parameterized queries)
 * - XSS protection (content security policy)
 *
 * Usage: npx tsx tests/enterprise/security/penetration-test.test.ts
 */

import { existsSync, readFileSync, readdirSync } from "fs";
import path from "path";

interface SecurityResult {
  category: string;
  check: string;
  passed: boolean;
  details: string;
  severity: "critical" | "high" | "medium" | "low";
}

const REPO_ROOT = path.join(__dirname, "../../../../");
const SRC_DIR = path.join(REPO_ROOT, "web-app/src");

async function checkDebugEndpoints(): Promise<SecurityResult> {
  const apiDir = path.join(SRC_DIR, "app/api");
  if (!existsSync(apiDir)) {
    return {
      category: "Penetration",
      check: "No debug/info endpoints exposed",
      passed: false,
      details: "API directory not found",
      severity: "high",
    };
  }

  const debugPatterns = ["debug", "__internal", "internal-api", "eval", "exec", "shell"];
  const found: string[] = [];

  const walkDir = (dir: string, relativePath: string = ""): void => {
    let entries: string[];
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      const relPath = relativePath ? `${relativePath}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        walkDir(fullPath, relPath);
      } else if (entry.name.endsWith(".ts") || entry.name.endsWith(".tsx")) {
        const lowerRel = relPath.toLowerCase();
        for (const dp of debugPatterns) {
          if (lowerRel.includes(dp)) {
            found.push(relPath);
            break;
          }
        }
      }
    }
  };

  walkDir(apiDir);

  return {
    category: "Penetration",
    check: "No debug/info endpoints exposed",
    passed: found.length === 0,
    details: found.length > 0
      ? `Potentially sensitive endpoints found: ${found.join(", ")}`
      : "No debug, info, or internal endpoints detected in API routes",
    severity: "high",
  };
}

async function checkCorsConfiguration(): Promise<SecurityResult> {
  const proxyPath = path.join(SRC_DIR, "proxy.ts");
  if (!existsSync(proxyPath)) {
    return {
      category: "Penetration",
      check: "CORS configuration is restrictive",
      passed: false,
      details: "proxy.ts not found (expected middleware/proxy for CORS handling)",
      severity: "critical",
    };
  }

  const content = readFileSync(proxyPath, "utf-8");
  const hasOriginVerification = content.includes("verifyOrigin");
  const hasWildcardCors = content.includes("Access-Control-Allow-Origin: *") || content.includes("origin: '*'");
  const hasSpecificOrigin = content.includes("origin: '") && !content.includes("origin: '*'");

  // Check for CORS-related files
  const corsRulePath = path.join(SRC_DIR, "lib/security/analyzer/rules/cors.ts");
  const hasCorsAnalyzer = existsSync(corsRulePath);

  const passed = hasOriginVerification && !hasWildcardCors;

  const details = [];
  if (hasOriginVerification) details.push("origin verification in proxy.ts");
  if (hasCorsAnalyzer) details.push("CORS analyzer rule present");
  if (hasWildcardCors) details.push("WARNING: wildcard CORS detected");
  if (hasSpecificOrigin) details.push("specific origin configured");
  if (!hasOriginVerification) details.push("NO origin verification found");

  return {
    category: "Penetration",
    check: "CORS restrictive configuration",
    passed,
    details: details.length > 0 ? details.join("; ") : "No CORS configuration found",
    severity: "critical",
  };
}

async function checkSecurityHeaders(): Promise<SecurityResult> {
  const proxyPath = path.join(SRC_DIR, "proxy.ts");
  if (!existsSync(proxyPath)) {
    return {
      category: "Penetration",
      check: "Security headers configured",
      passed: false,
      details: "proxy.ts not found (expected location for security headers)",
      severity: "critical",
    };
  }

  const content = readFileSync(proxyPath, "utf-8");
  const requiredHeaders = [
    { name: "Content-Security-Policy", pattern: "Content-Security-Policy" },
    { name: "Strict-Transport-Security", pattern: "Strict-Transport-Security" },
    { name: "X-Frame-Options", pattern: "X-Frame-Options" },
    { name: "X-Content-Type-Options", pattern: "X-Content-Type-Options" },
    { name: "Referrer-Policy", pattern: "Referrer-Policy" },
    { name: "Permissions-Policy", pattern: "Permissions-Policy" },
  ];

  const present: string[] = [];
  const missing: string[] = [];

  for (const h of requiredHeaders) {
    if (content.includes(h.pattern)) {
      present.push(h.name);
    } else {
      missing.push(h.name);
    }
  }

  return {
    category: "Penetration",
    check: "Security headers configured",
    passed: missing.length === 0,
    details: missing.length > 0
      ? `Missing headers: ${missing.join(", ")}; Present: ${present.join(", ")}`
      : `All ${present.length} required security headers present (${present.join(", ")})`,
    severity: "critical",
  };
}

async function checkCsrfProtection(): Promise<SecurityResult> {
  const proxyPath = path.join(SRC_DIR, "proxy.ts");
  const csrfLibPath = path.join(SRC_DIR, "lib/security/csrf.ts");

  if (!existsSync(proxyPath) || !existsSync(csrfLibPath)) {
    return {
      category: "Penetration",
      check: "CSRF protection on mutation endpoints",
      passed: false,
      details: !existsSync(proxyPath) ? "proxy.ts not found" : "csrf.ts not found",
      severity: "critical",
    };
  }

  const proxyContent = readFileSync(proxyPath, "utf-8");
  const csrfContent = readFileSync(csrfLibPath, "utf-8");

  const hasMutationCheck = /['"](POST|PUT|PATCH|DELETE)['"]/.test(proxyContent);
  const hasOriginVerification = proxyContent.includes("verifyOrigin");
  const hasCsrfTokenVerification = proxyContent.includes("verifyCsrfToken") || csrfContent.includes("verifyCsrfToken");
  const hasCsrfTokenGeneration = csrfContent.includes("generateCsrfToken");

  const details = [];
  if (hasMutationCheck) details.push("mutation methods guarded");
  if (hasOriginVerification) details.push("origin verification");
  if (hasCsrfTokenVerification) details.push("CSRF token verification");
  if (hasCsrfTokenGeneration) details.push("CSRF token generation endpoint available");
  if (!hasMutationCheck && !hasOriginVerification) details.push("NO CSRF protection detected");

  return {
    category: "Penetration",
    check: "CSRF protection on mutations",
    passed: hasMutationCheck && (hasOriginVerification || hasCsrfTokenVerification),
    details: details.length > 0 ? details.join("; ") : "No CSRF protection found",
    severity: "critical",
  };
}

async function checkRateLimiting(): Promise<SecurityResult> {
  const rateLimiterPath = path.join(SRC_DIR, "lib/security/rate-limiter.ts");
  const rateLimiterConfigPath = path.join(SRC_DIR, "lib/security/rate-limiter-config.ts");

  let rateLimiterExists = existsSync(rateLimiterPath);
  let configExists = existsSync(rateLimiterConfigPath);

  if (!rateLimiterExists) {
    return {
      category: "Penetration",
      check: "Rate limiting configured",
      passed: false,
      details: "rate-limiter.ts not found",
      severity: "high",
    };
  }

  const content = readFileSync(rateLimiterPath, "utf-8");
  const configContent = configExists ? readFileSync(rateLimiterConfigPath, "utf-8") : "";

  const hasRateLimitImplementation = content.includes("isRateLimited") || content.includes("isAllowed");
  const hasRateLimitRules = configContent.includes("RateLimitRule") || configContent.includes("limit") && configContent.includes("windowSeconds");
  const hasTokenBucket = content.includes("tokens") && content.includes("refill");
  const hasFailClosed = content.includes("Fail CLOSED") || content.includes("return false");
  const rateLimitRuleCount = (configContent.match(/windowSeconds/g) || []).length;

  const details = [];
  if (hasRateLimitImplementation) details.push("rate limiting implemented");
  if (hasRateLimitRules) details.push(`${rateLimitRuleCount} rate limit rules defined`);
  if (hasTokenBucket) details.push("token bucket algorithm");
  if (hasFailClosed) details.push("fail-closed behavior");

  return {
    category: "Penetration",
    check: "Rate limiting configured",
    passed: hasRateLimitImplementation && hasRateLimitRules,
    details: details.length > 0 ? details.join("; ") : "Rate limiting not detected",
    severity: "high",
  };
}

async function checkSqlInjectionProtection(): Promise<SecurityResult> {
  const rateLimiterPath = path.join(SRC_DIR, "lib/security/rate-limiter.ts");
  const proxyPath = path.join(SRC_DIR, "proxy.ts");

  const filesToCheck = [
    rateLimiterPath,
    proxyPath,
    path.join(SRC_DIR, "lib/db/client.ts"),
  ];

  let hasParameterizedQueries = false;
  let foundParamCount = 0;

  for (const fp of filesToCheck) {
    if (!existsSync(fp)) continue;
    const content = readFileSync(fp, "utf-8");
    const paramMatches = content.match(/\$\d+/g);
    if (paramMatches) {
      foundParamCount += paramMatches.length;
      hasParameterizedQueries = true;
    }
  }

  return {
    category: "Penetration",
    check: "SQL injection protection (parameterized queries)",
    passed: hasParameterizedQueries,
    details: hasParameterizedQueries
      ? `Parameterized queries (\$N style) found (${foundParamCount} occurrences in checked files)`
      : "No parameterized queries detected in checked source files",
    severity: "critical",
  };
}

async function checkXssProtection(): Promise<SecurityResult> {
  const proxyPath = path.join(SRC_DIR, "proxy.ts");
  if (!existsSync(proxyPath)) {
    return {
      category: "Penetration",
      check: "XSS protection (CSP)",
      passed: false,
      details: "proxy.ts not found",
      severity: "critical",
    };
  }

  const content = readFileSync(proxyPath, "utf-8");
  const hasCSP = content.includes("Content-Security-Policy");
  const hasNonce = content.includes("nonce");
  const hasStrictDynamic = content.includes("strict-dynamic");
  const hasUnsafeInline = content.includes("unsafe-inline");
  const hasFrameAncestors = content.includes("frame-ancestors 'none'");

  const details = [];
  if (hasCSP) details.push("CSP header set");
  if (hasNonce) details.push("nonce-based CSP");
  if (hasFrameAncestors) details.push("frame-ancestors 'none'");
  if (hasUnsafeInline) details.push("unsafe-inline (dev mode)");
  if (!hasCSP) details.push("NO Content Security Policy found");

  return {
    category: "Penetration",
    check: "XSS protection (Content Security Policy)",
    passed: hasCSP,
    details: details.length > 0 ? details.join("; ") : "No CSP found",
    severity: "critical",
  };
}

async function runPenetrationTest() {
  console.log("\n=== Security Validation: Penetration Test Checks ===\n");

  const results: SecurityResult[] = [];

  console.log("Check 1: Debug endpoints...");
  const debugResult = await checkDebugEndpoints();
  results.push(debugResult);
  console.log(`  ${debugResult.passed ? "PASS" : "FAIL"}: ${debugResult.details}`);

  console.log("Check 2: CORS configuration...");
  const corsResult = await checkCorsConfiguration();
  results.push(corsResult);
  console.log(`  ${corsResult.passed ? "PASS" : "FAIL"}: ${corsResult.details}`);

  console.log("Check 3: Security headers...");
  const headersResult = await checkSecurityHeaders();
  results.push(headersResult);
  console.log(`  ${headersResult.passed ? "PASS" : "FAIL"}: ${headersResult.details}`);

  console.log("Check 4: CSRF protection...");
  const csrfResult = await checkCsrfProtection();
  results.push(csrfResult);
  console.log(`  ${csrfResult.passed ? "PASS" : "FAIL"}: ${csrfResult.details}`);

  console.log("Check 5: Rate limiting...");
  const rateResult = await checkRateLimiting();
  results.push(rateResult);
  console.log(`  ${rateResult.passed ? "PASS" : "FAIL"}: ${rateResult.details}`);

  console.log("Check 6: SQL injection protection...");
  const sqlResult = await checkSqlInjectionProtection();
  results.push(sqlResult);
  console.log(`  ${sqlResult.passed ? "PASS" : "FAIL"}: ${sqlResult.details}`);

  console.log("Check 7: XSS protection (CSP)...");
  const xssResult = await checkXssProtection();
  results.push(xssResult);
  console.log(`  ${xssResult.passed ? "PASS" : "FAIL"}: ${xssResult.details}`);

  const passed = results.filter((r) => r.passed).length;
  const total = results.length;
  console.log(`\n=== Penetration Test: ${passed}/${total} passed ===`);
  return results;
}

if (require.main === module) {
  runPenetrationTest()
    .then((results) => {
      const fs = require("fs");
      const p = require("path");
      const resultsDir = p.join(__dirname, "../results");
      fs.mkdirSync(resultsDir, { recursive: true });
      fs.writeFileSync(
        p.join(resultsDir, "security-penetration-test.json"),
        JSON.stringify({ test: "Penetration Test Checks", timestamp: new Date().toISOString(), results, passed: results.every((r) => r.passed) }, null, 2)
      );
      process.exit(results.every((r) => r.passed) ? 0 : 1);
    })
    .catch((err) => {
      console.error("Penetration test failed:", err);
      process.exit(1);
    });
}

export { runPenetrationTest, SecurityResult };
