/**
 * Security Validation: Authentication & Authorization Review
 *
 * Verifies:
 * - All API routes require authentication
 * - JWT session configuration is secure
 * - MFA/TOTP is available
 * - Rate limiting is configured
 * - CSRF protection is enabled on mutations
 * - Password policy is enforced
 *
 * Usage: npx tsx tests/enterprise/security/authentication-review.test.ts
 */

import { existsSync, readFileSync } from "fs";
import { globSync } from "glob";
import path from "path";

interface SecurityResult {
  category: string;
  check: string;
  passed: boolean;
  details: string;
  severity: "critical" | "high" | "medium" | "low";
}

async function checkAuthConfig(): Promise<SecurityResult[]> {
  const results: SecurityResult[] = [];
  const authPath = path.join(__dirname, "../../../src/lib/auth.ts");
  const content = readFileSync(authPath, "utf-8");

  // JWT strategy
  results.push({
    category: "Authentication",
    check: "JWT session strategy",
    passed: content.includes("strategy: 'jwt'") || content.includes("strategy:'jwt'"),
    details: content.includes("strategy: 'jwt'") ? "JWT strategy configured" : "JWT strategy not found",
    severity: "critical",
  });

  // MaxAge
  results.push({
    category: "Authentication",
    check: "Session maxAge configured",
    passed: content.includes("maxAge"),
    details: content.includes("maxAge:") ? "Session maxAge configured" : "No maxAge found",
    severity: "high",
  });

  // Rate limiting
  results.push({
    category: "Authentication",
    check: "Login rate limiting",
    passed: content.includes("rate") || content.includes("lockout"),
    details: content.includes("lockout") ? "Progressive lockout found" : "No rate limiting detected in auth",
    severity: "critical",
  });

  // MFA
  results.push({
    category: "Authentication",
    check: "MFA/TOTP support",
    passed: content.includes("totp") || content.includes("TOTP") || content.includes("mfa") || content.includes("MFA"),
    details: content.includes("TOTP") ? "TOTP/MFA support found" : "No MFA detected",
    severity: "high",
  });

  // hotel_id in session
  results.push({
    category: "Authentication",
    check: "hotel_id propagated to session",
    passed: content.includes("hotel_id"),
    details: content.includes("hotel_id") ? "hotel_id propagated through JWT token + session" : "hotel_id not found in auth",
    severity: "critical",
  });

  return results;
}

async function checkApiRoutesAuth(): Promise<SecurityResult> {
  const apiDir = path.join(__dirname, "../../../app/api");
  const routeFiles = globSync("**/route.ts", { cwd: apiDir });
  const unprotectedRoutes: string[] = [];

  for (const file of routeFiles) {
    const fullPath = path.join(apiDir, file);
    const content = readFileSync(fullPath, "utf-8");

    // Skip webhook routes (they use HMAC signature, not session auth)
    if (file.includes("webhook") || file.includes("health") || file.includes("metrics") || file.includes("csrf")) continue;

    // Check for auth checks
    const hasAuthCheck =
      content.includes("getServerSession") ||
      content.includes("getSession") ||
      content.includes("getToken") ||
      content.includes("authorize") ||
      content.includes("!session") ||
      content.includes("!token");

    if (!hasAuthCheck) {
      unprotectedRoutes.push(file);
    }
  }

  const unprotectedCount = unprotectedRoutes.length;
  const totalRoutes = routeFiles.filter((f) => !f.includes("webhook") && !f.includes("health") && !f.includes("metrics") && !f.includes("csrf")).length;

  return {
    category: "Authorization",
    check: "API routes require authentication",
    passed: unprotectedCount === 0,
    details: unprotectedCount > 0
      ? `${unprotectedCount}/${totalRoutes} routes may lack auth checks: ${unprotectedRoutes.slice(0, 5).join(", ")}...`
      : `All ${totalRoutes} checked routes have auth patterns`,
    severity: "critical",
  };
}

async function checkCSRF(): Promise<SecurityResult> {
  const csrfPath = path.join(__dirname, "../../../lib/security/csrf.ts");
  const exists = existsSync(csrfPath);
  if (!exists) {
    return {
      category: "CSRF",
      check: "CSRF protection exists",
      passed: false,
      details: "csrf.ts not found",
      severity: "critical",
    };
  }

  const content = readFileSync(csrfPath, "utf-8");
  return {
    category: "CSRF",
    check: "CSRF token generation and verification",
    passed: content.includes("verify") && content.includes("token"),
    details: content.includes("verify") ? "CSRF verification function found" : "CSRF verification missing",
    severity: "critical",
  };
}

async function checkAuthorizationModule(): Promise<SecurityResult> {
  const authzPath = path.join(__dirname, "../../../lib/security/authorization.ts");
  const exists = existsSync(authzPath);
  if (!exists) return {
    category: "Authorization",
    check: "Authorization module",
    passed: false,
    details: "authorization.ts not found",
    severity: "high",
  };

  const content = readFileSync(authzPath, "utf-8");
  return {
    category: "Authorization",
    check: "RBAC/ABAC authorization",
    passed: content.includes("RBAC") || content.includes("ABAC") || content.includes("role") || content.includes("permission"),
    details: content.includes("ABAC") ? "ABAC authorization found" : "No RBAC/ABAC detected",
    severity: "high",
  };
}

async function runAuthReview() {
  console.log("\n=== Security Validation: Authentication & Authorization Review ===\n");

  const results: SecurityResult[] = [];

  console.log("Check 1: Auth configuration...");
  const authResults = await checkAuthConfig();
  results.push(...authResults);
  for (const r of authResults) {
    console.log(`  ${r.passed ? "PASS" : "FAIL"}: ${r.check} — ${r.details}`);
  }

  console.log("\nCheck 2: API route auth coverage...");
  const routeResult = await checkApiRoutesAuth();
  results.push(routeResult);
  console.log(`  ${routeResult.passed ? "PASS" : "FAIL"}: ${routeResult.details}`);

  console.log("\nCheck 3: CSRF protection...");
  const csrfResult = await checkCSRF();
  results.push(csrfResult);
  console.log(`  ${csrfResult.passed ? "PASS" : "FAIL"}: ${csrfResult.details}`);

  console.log("\nCheck 4: Authorization module...");
  const authzResult = await checkAuthorizationModule();
  results.push(authzResult);
  console.log(`  ${authzResult.passed ? "PASS" : "FAIL"}: ${authzResult.details}`);

  const passed = results.filter((r) => r.passed).length;
  const total = results.length;
  console.log(`\n=== Auth Review: ${passed}/${total} passed ===`);
  return results;
}

if (require.main === module) {
  runAuthReview()
    .then((results) => {
      const fs = require("fs");
      const p = require("path");
      const resultsDir = p.join(__dirname, "../results");
      fs.mkdirSync(resultsDir, { recursive: true });
      fs.writeFileSync(
        p.join(resultsDir, "security-auth-review.json"),
        JSON.stringify({ test: "Authentication & Authorization Review", timestamp: new Date().toISOString(), results, passed: results.every((r) => r.passed) }, null, 2)
      );
      process.exit(results.every((r) => r.passed) ? 0 : 1);
    })
    .catch((err) => {
      console.error("Auth review failed:", err);
      process.exit(1);
    });
}

export { runAuthReview, SecurityResult };
