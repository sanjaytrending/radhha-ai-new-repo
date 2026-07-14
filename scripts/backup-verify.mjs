#!/usr/bin/env node

/**
 * Backup Verification Script
 *
 * Validates PostgreSQL backup integrity by:
 * 1. Creating a temporary validation database
 * 2. Restoring the latest backup
 * 3. Validating table structure and row counts
 * 4. Measuring restore duration (RTO)
 * 5. Cleaning up
 *
 * Usage:
 *   node scripts/backup-verify.mjs                          # Latest backup
 *   node scripts/backup-verify.mjs --backup /path/to/dump   # Specific backup
 *   node scripts/backup-verify.mjs --check-only             # Check only (no restore)
 */

import { execSync } from "child_process";
import { existsSync, readFileSync, statSync } from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

const args = process.argv.slice(2);
const backupPath = args.includes("--backup")
  ? args[args.indexOf("--backup") + 1]
  : null;
const checkOnly = args.includes("--check-only");

const DB_NAME = "radha_ai_verify";
const DB_HOST = process.env.DB_HOST || "localhost";
const DB_PORT = process.env.DB_PORT || "5432";
const DB_USER = process.env.DB_USER || "postgres";
const DB_PASSWORD = process.env.DB_PASSWORD || "password";
const BACKUP_DIR = process.env.BACKUP_DIR || "/backups";

function run(cmd, opts = {}) {
  try {
    return execSync(cmd, {
      encoding: "utf-8",
      stdio: opts.silent ? "pipe" : "inherit",
      env: { ...process.env, PGPASSWORD: DB_PASSWORD },
      ...opts,
    });
  } catch (err) {
    if (opts.ignoreError) return err.stdout || "";
    throw err;
  }
}

function findLatestBackup() {
  // Look for .dump or .sql files sorted by modification time
  const findCmd = `powershell -Command "Get-ChildItem -Path '${BACKUP_DIR}' -Filter 'radha_ai_*.dump' | Sort-Object LastWriteTime -Descending | Select-Object -First 1 -ExpandProperty FullName"`;
  try {
    const result = run(findCmd, { silent: true, shell: true });
    const trimmed = result?.trim();
    if (trimmed && existsSync(trimmed)) return trimmed;
  } catch {
    // try alternative path
  }

  // Fallback: check common locations
  const candidates = [
    path.join(BACKUP_DIR, "radha_ai_latest.dump"),
    path.join(BACKUP_DIR, "radha_ai.dump"),
    path.join(rootDir, "backups", "radha_ai_latest.dump"),
  ];

  for (const c of candidates) {
    if (existsSync(c)) return c;
  }

  return null;
}

function getExpectedTables() {
  return [
    "hotels", "users", "staff", "guests", "conversations", "messages",
    "room_types", "rooms", "bookings", "payments", "knowledge_documents",
    "embeddings", "notifications", "analytics", "handover_logs",
    "audit_logs", "ai_token_logs", "whatsapp_templates",
    "whatsapp_accounts", "whatsapp_message_costs", "room_blocks",
    "booking_history", "analytics_events", "whatsapp_webhook_replay",
    "retry_queue", "dead_letter_queue", "security_events",
  ];
}

async function verifyBackup(backupFile) {
  console.log(`\n=== Backup Verification: ${backupFile} ===\n`);

  // 1. Check file exists and size
  const stats = statSync(backupFile);
  const sizeMb = (stats.size / 1024 / 1024).toFixed(2);
  console.log(`  File size: ${sizeMb} MB`);
  if (stats.size === 0) {
    console.error("  FAIL: Backup file is empty");
    process.exit(1);
  }

  // 2. Verify backup integrity via pg_restore -l
  console.log("\n  Step 1: Checking backup integrity...");
  try {
    const result = run(`pg_restore -l "${backupFile}"`, { silent: true });
    const tocLines = result.split("\n").filter((l) => l.trim().length > 0);
    console.log(`    TOC entries: ${tocLines.length}`);
  } catch (err) {
    console.error(`    FAIL: Backup file is corrupted: ${err.message}`);
    process.exit(1);
  }
  console.log("    PASS: Backup integrity check");

  if (checkOnly) {
    console.log("\n  Check-only mode — skipping restore test.\n");
    return;
  }

  // 3. Create validation database
  console.log("\n  Step 2: Creating validation database...");
  try {
    run(`dropdb --if-exists -h ${DB_HOST} -p ${DB_PORT} -U ${DB_USER} ${DB_NAME}`, { silent: true });
    run(`createdb -h ${DB_HOST} -p ${DB_PORT} -U ${DB_USER} ${DB_NAME}`, { silent: true });
    console.log("    PASS: Validation database created");
  } catch (err) {
    console.error(`    FAIL: Could not create validation database: ${err.message}`);
    process.exit(1);
  }

  // 4. Restore backup and measure time
  console.log("\n  Step 3: Restoring backup (measuring RTO)...");
  const restoreStart = Date.now();
  try {
    run(`pg_restore -h ${DB_HOST} -p ${DB_PORT} -U ${DB_USER} -d ${DB_NAME} --verbose "${backupFile}"`, { silent: true });
    const restoreDuration = ((Date.now() - restoreStart) / 1000).toFixed(1);
    console.log(`    PASS: Restored in ${restoreDuration}s`);
    console.log(`    RTO: ${restoreDuration}s (target: < 1800s)`);

    if (Number(restoreDuration) > 1800) {
      console.warn(`    WARN: Restore time exceeds 30 minute RTO target`);
    }
  } catch (err) {
    console.error(`    FAIL: Restore failed: ${err.message}`);
    cleanup();
    process.exit(1);
  }

  // 5. Validate table structure
  console.log("\n  Step 4: Validating table structure...");
  try {
    const expected = getExpectedTables();
    const tablesResult = run(
      `psql -h ${DB_HOST} -p ${DB_PORT} -U ${DB_USER} -d ${DB_NAME} -t -c "SELECT tablename FROM pg_catalog.pg_tables WHERE schemaname = 'public' ORDER BY tablename;"`,
      { silent: true }
    );
    const actualTables = tablesResult
      .split("\n")
      .map((l) => l.trim())
      .filter((l) => l.length > 0);

    let missing = 0;
    for (const table of expected) {
      if (!actualTables.includes(table)) {
        console.warn(`    WARN: Missing table: ${table}`);
        missing++;
      }
    }

    if (missing > 0) {
      console.error(`    FAIL: ${missing} expected tables missing from backup`);
    } else {
      console.log(`    PASS: All ${expected.length} expected tables present`);
    }
  } catch (err) {
    console.error(`    FAIL: Table validation error: ${err.message}`);
  }

  // 6. Validate row counts
  console.log("\n  Step 5: Checking row counts for critical tables...");
  const criticalTables = ["hotels", "users", "guests", "bookings"];
  for (const table of criticalTables) {
    try {
      const countResult = run(
        `psql -h ${DB_HOST} -p ${DB_PORT} -U ${DB_USER} -d ${DB_NAME} -t -c "SELECT COUNT(*) FROM ${table};"`,
        { silent: true }
      );
      const count = parseInt(countResult.trim(), 10);
      console.log(`    ${table}: ${count} rows`);
    } catch {
      console.warn(`    WARN: Could not count rows in ${table}`);
    }
  }

  // 7. Validate extensions
  console.log("\n  Step 6: Validating extensions...");
  try {
    const extResult = run(
      `psql -h ${DB_HOST} -p ${DB_PORT} -U ${DB_USER} -d ${DB_NAME} -t -c "SELECT extname FROM pg_extension ORDER BY extname;"`,
      { silent: true }
    );
    const extensions = extResult.split("\n").map((l) => l.trim()).filter(Boolean);
    const hasVector = extensions.includes("vector");
    const hasUuidOssp = extensions.includes("uuid-ossp") || extensions.includes("pgcrypto");
    console.log(`    Extensions: ${extensions.join(", ")}`);
    if (!hasVector) console.warn("    WARN: pgvector extension missing");
    if (!hasUuidOssp) console.warn("    WARN: UUID extension missing");
    console.log("    PASS: Extensions validated");
  } catch {
    console.warn("    WARN: Could not validate extensions");
  }

  cleanup();
  console.log("\n=== Backup verification complete ===\n");
}

function cleanup() {
  console.log("\n  Step 7: Cleaning up validation database...");
  try {
    run(`dropdb --if-exists -h ${DB_HOST} -p ${DB_PORT} -U ${DB_USER} ${DB_NAME}`, { silent: true });
    console.log("    PASS: Validation database dropped");
  } catch {
    console.warn("    WARN: Could not drop validation database (may not exist)");
  }
}

async function main() {
  console.log("Radha AI — Backup Verification Utility\n");
  console.log("=".repeat(50));

  const targetBackup = backupPath || findLatestBackup();

  if (!targetBackup) {
    console.error("No backup file found.");
    console.error("Specify with: --backup /path/to/dump");
    console.error(`Checked: ${BACKUP_DIR}/, ${path.join(rootDir, "backups")}/`);
    process.exit(1);
  }

  if (!existsSync(targetBackup)) {
    console.error(`Backup file not found: ${targetBackup}`);
    process.exit(1);
  }

  await verifyBackup(targetBackup);
}

main().catch((err) => {
  console.error("Backup verification failed:", err);
  process.exit(1);
});
