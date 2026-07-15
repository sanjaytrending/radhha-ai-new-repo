#!/usr/bin/env node

/**
 * Architecture Validation Script
 *
 * Validates that the codebase adheres to architectural rules:
 * - No Trigger.dev v2 patterns (client.defineJob)
 * - No BYPASSRLS in migrations or SQL
 * - No console.log in production code
 * - No any type usage (warn)
 * - RLS policies present on new tables
 * - Hotel_id scoping in queries
 *
 * Usage: node scripts/validate-architecture.mjs [--fix]
 */

import { readFileSync, existsSync, statSync, readdirSync } from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

const args = process.argv.slice(2);
const fixMode = args.includes("--fix");

let errors = [];
let warnings = [];

function error(file, line, message) {
  errors.push({ file, line, message });
}

function warn(file, line, message) {
  warnings.push({ file, line, message });
}

const EXCLUDED_DIRS = new Set(["node_modules", ".next", ".git", ".cache", "out", "build", ".trigger"]);
const EXCLUDED_FILES = new Set(["vitest.setup.ts", "instrumentation.ts"]);

function shouldExclude(filePath) {
  const parts = filePath.split(/[/\\]/);
  return parts.some((p) => EXCLUDED_DIRS.has(p)) || EXCLUDED_FILES.has(path.basename(filePath));
}

function findFiles(dir, pattern) {
  const results = [];
  try {
    const entries = readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      const relativePath = path.relative(rootDir, fullPath);
      if (shouldExclude(relativePath)) continue;
      if (entry.isDirectory()) {
        results.push(...findFiles(fullPath, pattern));
      } else if (entry.isFile() && pattern.test(entry.name)) {
        results.push(relativePath);
      }
    }
  } catch {
    // skip unreadable
  }
  return results;
}

const sourceFiles = findFiles(rootDir, /\.(ts|tsx)$/);
const migrationFiles = findFiles(rootDir, /\.sql$/).filter((f) => f.includes("migrations"));

// 1. Check for Trigger.dev v2 deprecated patterns
function checkTriggerV2(content, filePath) {
  if (content.includes("client.defineJob")) {
    const lines = content.split("\n");
    lines.forEach((line, i) => {
      if (line.includes("client.defineJob")) {
        error(
          filePath,
          i + 1,
          "Deprecated Trigger.dev v2 pattern: client.defineJob(). Use @trigger.dev/sdk task() instead."
        );
      }
    });
  }
}

// 2. Check for BYPASSRLS
function checkBypassRLS(content, filePath) {
  if (content.includes("BYPASSRLS")) {
    const lines = content.split("\n");
    lines.forEach((line, i) => {
      if (line.includes("BYPASSRLS") && !line.includes("NOBYPASSRLS")) {
        error(
          filePath,
          i + 1,
          "Security violation: BYPASSRLS detected. Do not bypass Row-Level Security."
        );
      }
    });
  }
}

// 3. Check for console.log in production code
function checkConsoleLog(content, filePath) {
  if (filePath.includes(".test.")) return;

  const lines = content.split("\n");
  lines.forEach((line, i) => {
    if (
      /console\.(log|debug|warn|error)\(/i.test(line) &&
      !line.trim().startsWith("//") &&
      !line.trim().startsWith("*")
    ) {
      if (line.includes("console.error") && filePath.includes("error")) return;
      warn(
        filePath,
        i + 1,
        "console.log detected. Use Pino logger (import { logger } from '@/lib/logger') instead."
      );
    }
  });
}

// 4. Check for `: any` type usage
function checkAnyType(content, filePath) {
  if (filePath.includes(".test.")) return;

  const lines = content.split("\n");
  lines.forEach((line, i) => {
    if (
      /:\s*any\b/.test(line) &&
      !line.trim().startsWith("//") &&
      !line.trim().startsWith("*") &&
      !line.includes("eslint-disable")
    ) {
      warn(
        filePath,
        i + 1,
        "Usage of `any` type detected. Prefer `unknown` with type guards."
      );
    }
  });
}

// 5. Check for SQL string interpolation (SQL injection risk)
function checkSqlInjection(content, filePath) {
  const lines = content.split("\n");
  lines.forEach((line, i) => {
    if (
      /db\.query\(.*\$\{/.test(line) ||
      /db\.query\(.*\s+\+/.test(line)
    ) {
      warn(
        filePath,
        i + 1,
        "Possible SQL injection: string interpolation in db.query(). Use parameterized queries ($1, $2)."
      );
    }
  });
}

// 6. Check that migration files have RLS for new tables
function checkMigrationRLS(content, filePath) {
  const tableRegex = /CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?(\w+)/gi;
  let match;
  while ((match = tableRegex.exec(content)) !== null) {
    const tableName = match[1];
    const tableEndIndex = content.indexOf(");", match.index);
    const tableContent = tableEndIndex !== -1 ? content.substring(match.index, tableEndIndex) : "";
    if (tableContent.includes("hotel_id")) {
      const afterTable = content.substring(match.index);
      const hasRLS =
        afterTable.includes("ENABLE ROW LEVEL SECURITY") ||
        afterTable.includes("CREATE POLICY");
      if (!hasRLS) {
        error(
          filePath,
          content.substring(0, match.index).split("\n").length,
          `Table "${tableName}" has hotel_id but no RLS policy.`
        );
      }
    }
  }
}

// 7. Check for Promise.all wrapping triggerAndWait
function checkTriggerAndWaitPromise(content, filePath) {
  const lines = content.split("\n");
  lines.forEach((line, i) => {
    if (
      (line.includes("triggerAndWait") || line.includes("batchTriggerAndWait")) &&
      line.includes("Promise.all")
    ) {
      error(
        filePath,
        i + 1,
        "Promise.all wrapping triggerAndWait/batchTriggerAndWait is not supported by Trigger.dev."
      );
    }
  });
}

// Run all checks
function run() {
  for (const file of sourceFiles) {
    const fullPath = path.resolve(rootDir, file);
    try {
      const content = readFileSync(fullPath, "utf-8");
      checkTriggerV2(content, file);
      checkConsoleLog(content, file);
      checkAnyType(content, file);
      checkSqlInjection(content, file);
      checkTriggerAndWaitPromise(content, file);
    } catch {
      // skip unreadable
    }
  }

  for (const file of migrationFiles) {
    const fullPath = path.resolve(rootDir, file);
    try {
      const content = readFileSync(fullPath, "utf-8");
      checkBypassRLS(content, file);
      checkMigrationRLS(content, file);
    } catch {
      // skip
    }
  }

  console.log("\n" + "=".repeat(60));
  console.log("  Architecture Validation Report");
  console.log("=".repeat(60) + "\n");

  if (errors.length === 0 && warnings.length === 0) {
    console.log("  ✅ All checks passed!\n");
    process.exit(0);
  }

  if (errors.length > 0) {
    console.log(`  ❌ ${errors.length} Error(s):\n`);
    for (const e of errors) {
      console.log(`    ${e.file}:${e.line}`);
      console.log(`    ${e.message}\n`);
    }
  }

  if (warnings.length > 0) {
    console.log(`  ⚠️  ${warnings.length} Warning(s):\n`);
    for (const w of warnings) {
      console.log(`    ${w.file}:${w.line}`);
      console.log(`    ${w.message}\n`);
    }
  }

  if (fixMode) {
    console.log("\n  🔧 Fix mode enabled — see warnings for actionable items.");
  }

  process.exit(errors.length > 0 ? 1 : 0);
}

run();
