import { Client } from 'pg';
import { spawnSync } from 'child_process';
import fs from 'fs';
import path from 'path';

// Parse .env manually
function loadEnv() {
  const envPath = path.join(process.cwd(), '.env');
  if (fs.existsSync(envPath)) {
    const content = fs.readFileSync(envPath, 'utf8');
    content.split('\n').forEach((line) => {
      const match = line.match(/^\s*([\w.-]+)\s*=\s*(.*)?\s*$/);
      if (match) {
        const key = match[1];
        let value = match[2] || '';
        if (value.startsWith('"') && value.endsWith('"')) {
          value = value.substring(1, value.length - 1);
        } else if (value.startsWith("'") && value.endsWith("'")) {
          value = value.substring(1, value.length - 1);
        }
        process.env[key] = value.trim();
      }
    });
  }
}

loadEnv();

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  console.error('[Error] DATABASE_URL is not defined in your environment.');
  process.exit(1);
}

// Parse database URL to connect to the postgres database first
const dbUrlMatch = connectionString.match(/postgresql:\/\/([^:]+):([^@]+)@([^:/]+):(\d+)\/([^?]+)/);
if (!dbUrlMatch) {
  console.error('[Error] Failed to parse DATABASE_URL.');
  process.exit(1);
}

const [, dbUser, dbPassword, dbHost, dbPort, dbName] = dbUrlMatch;
const isLocal = dbHost.includes('localhost') || dbHost.includes('127.0.0.1');

// Use real credentials parsed from DATABASE_URL
const superuserConnectionString = isLocal 
  ? `postgresql://postgres:password@${dbHost}:${dbPort}/postgres`
  : `postgresql://${dbUser}:${dbPassword}@${dbHost}:${dbPort}/postgres`;

const targetDbConnectionString = isLocal
  ? `postgresql://postgres:password@${dbHost}:${dbPort}/${dbName}`
  : `postgresql://${dbUser}:${dbPassword}@${dbHost}:${dbPort}/${dbName}`;

async function executeScript(scriptName: string) {
  console.log(`[db:setup] Executing script: ${scriptName}...`);
  const scriptPath = path.join(process.cwd(), 'scripts', scriptName);
  const result = spawnSync('npx', ['tsx', `"${scriptPath}"`], { stdio: 'inherit', shell: true });
  if (result.status !== 0) {
    throw new Error(`[db:setup] Script ${scriptName} failed with exit code ${result.status}`);
  }
}

async function setup() {
  console.log('\n=============================================================');
  console.log('            RADHA AI — AUTOMATED DATABASE SETUP & MIGRATOR    ');
  console.log('=============================================================\n');

  if (isLocal) {
    // 1. Connect to pg system db to drop & recreate target db
    const sysClient = new Client({ connectionString: superuserConnectionString });
    try {
      console.log(`[db:setup] Connecting as superuser to verify/recreate database '${dbName}'...`);
      await sysClient.connect();

      // Terminate active connections
      await sysClient.query(`
        SELECT pg_terminate_backend(pg_stat_activity.pid)
        FROM pg_stat_activity
        WHERE pg_stat_activity.datname = $1
          AND pid <> pg_backend_pid()
      `, [dbName]).catch(() => {});

      await sysClient.query(`DROP DATABASE IF EXISTS ${dbName}`);
      await sysClient.query(`CREATE DATABASE ${dbName}`);
      console.log(`[db:setup] Database '${dbName}' created successfully.`);
    } catch (err: any) {
      console.error('[db:setup] System DB check failed:', err.message);
      process.exit(1);
    } finally {
      await sysClient.end();
    }
  } else {
    // PRODUCTION / REMOTE DATABASE.
    // The legacy behaviour here was to DROP SCHEMA public CASCADE on every run,
    // which destroys all production data on any container restart. That is now
    // opt-in behind RADHA_ALLOW_DB_RESET=true. By default we delegate to the
    // idempotent migrator, which never drops data.
    const allowReset = process.env.RADHA_ALLOW_DB_RESET === 'true';
    if (!allowReset) {
      console.log('[db:setup] Non-destructive mode (RADHA_ALLOW_DB_RESET is not "true").');
      console.log('[db:setup] Delegating to the idempotent migrator: npm run db:migrate');
      const r = spawnSync('npx', ['tsx', 'scripts/db-migrate.ts'], {
        stdio: 'inherit',
        shell: true,
        env: process.env,
      });
      if (r.status !== 0) process.exit(r.status ?? 1);
      return;
    }

    // Connect to target DB directly and clean schema (explicit reset only)
    const sysClient = new Client({ connectionString: targetDbConnectionString });
    try {
      console.log(`[db:setup] Connecting to remote database to reset public schema...`);
      await sysClient.connect();
      await sysClient.query(`DROP SCHEMA IF EXISTS public CASCADE`);
      await sysClient.query(`CREATE SCHEMA public`);
      await sysClient.query(`GRANT ALL ON SCHEMA public TO public`);
      console.log(`[db:setup] Public schema reset successfully.`);
    } catch (err: any) {
      console.error('[db:setup] Remote DB cleanup failed:', err.message);
      process.exit(1);
    } finally {
      await sysClient.end();
    }
  }

  // 2. Initialize Base Schema & Phase 8 baseline tables
  try {
    await executeScript('init-db-schema.ts');
    await executeScript('migrate-phase8-additions.ts');
  } catch (err: any) {
    console.error('[db:setup FAILURE] Base schema or Phase 8 baseline initialization failed:', err.message);
    process.exit(1);
  }

  // 3. Connect to the new database as superuser and execute all SQL migrations sequentially
  const dbClient = new Client({ connectionString: targetDbConnectionString });
  try {
    console.log('\n[db:setup] Connecting to target database to run SQL migrations...');
    await dbClient.connect();

    // Recreate payments table with the correct columns from the beginning so RLS policy files and migrations execute cleanly
    console.log('[db:setup] Aligning payments table schema and application roles for migrations...');
    await dbClient.query(`
      -- Create radha_app login role if it does not exist
      DO $$
      BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'radha_app') THEN
          CREATE ROLE radha_app WITH LOGIN PASSWORD 'radha_secure_app_pass_2026';
        END IF;
      END
      $$;

      DROP TABLE IF EXISTS payments CASCADE;
      CREATE TABLE payments (
        id                   UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
        hotel_id             UUID        NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
        booking_id           UUID        NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
        guest_id             UUID        REFERENCES guests(id) ON DELETE SET NULL,
        razorpay_order_id    TEXT        UNIQUE,
        razorpay_payment_id  TEXT        UNIQUE DEFAULT NULL,
        razorpay_signature   TEXT        DEFAULT NULL,
        amount               NUMERIC(12,2) NOT NULL,
        currency             VARCHAR(3)  NOT NULL DEFAULT 'INR',
        status               VARCHAR(30) NOT NULL DEFAULT 'created',
        method               VARCHAR(50) DEFAULT NULL,
        refund_id            TEXT        DEFAULT NULL,
        refund_amount        NUMERIC(12,2) DEFAULT NULL,
        refund_reason        TEXT        DEFAULT NULL,
        refunded_at          TIMESTAMPTZ DEFAULT NULL,
        metadata             JSONB       DEFAULT '{}',
        created_at           TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
        updated_at           TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
      );
    `);

    const migrationsDir = path.join(process.cwd(), 'src/lib/db/migrations');
    if (!fs.existsSync(migrationsDir)) {
      throw new Error(`Migrations directory not found at: ${migrationsDir}`);
    }

    // Bootstrap base schema if absent. The migrations under src/lib/db/migrations
    // are additive and assume the core tables from scripts/init-database.sql exist.
    // On a fresh database, apply that base first (idempotent) so the subsequent
    // additive migrations succeed. Mirrors the production db:migrate flow.
    const baseCheck = await dbClient.query(`
      SELECT 1 FROM information_schema.tables
      WHERE table_schema = 'public' AND table_name = 'hotels' LIMIT 1
    `);
    if ((baseCheck.rowCount ?? 0) === 0) {
      const initPath = path.join(process.cwd(), 'scripts', 'init-database.sql');
      if (fs.existsSync(initPath)) {
        console.log('[db:setup] No base schema — applying init-database.sql...');
        let initSql = fs.readFileSync(initPath, 'utf8');
        initSql = initSql.replace(/CREATE EXTENSION (IF NOT EXISTS )?("?vector"?);?/gi, '-- CREATE EXTENSION vector;');
        initSql = initSql.replace(/VECTOR\(1536\)/gi, 'vector');
        initSql = initSql.replace(/VECTOR\(768\)/gi, 'vector');
        initSql = initSql.split('\n').map((line) => line.toLowerCase().includes('using hnsw') ? '-- ' + line : line).join('\n');
        await dbClient.query(initSql);
        console.log('[db:setup] Base schema applied.');
      } else {
        console.warn('[db:setup] init-database.sql not found — additive migrations may fail.');
      }
    }

    const files = fs.readdirSync(migrationsDir)
      .filter(file => file.endsWith('.sql'))
      .sort((a, b) => a < b ? -1 : a > b ? 1 : 0);

    console.log(`[db:setup] Found ${files.length} SQL migrations. Applying sequentially...`);

    for (const file of files) {
      if (file.includes('v2_verify')) {
        console.log(`[db:setup] Skipping verification script for local mock vector environment: ${file}`);
        continue;
      }

      // Drop old subscriptions and invoices template tables right before Whitelabel migration to let it recreate them with correct fields (agency_id, etc.)
      if (file.includes('063_phase9_enterprise_whitelabel')) {
        console.log('[db:setup] Dropping old subscriptions and invoices tables to allow whitelabel schema migration to recreate them...');
        await dbClient.query('DROP TABLE IF EXISTS subscriptions CASCADE');
        await dbClient.query('DROP TABLE IF EXISTS invoices CASCADE');
      }

      console.log(`[db:setup] Running migration: ${file}...`);
      const filePath = path.join(migrationsDir, file);
      let sql = fs.readFileSync(filePath, 'utf8');

      // Align pgvector configurations for offline fallback
      sql = sql.replace(/CREATE EXTENSION (IF NOT EXISTS )?("?vector"?);?/gi, '-- CREATE EXTENSION vector;');
      sql = sql.replace(/VECTOR\(1536\)/gi, 'vector');
      sql = sql.replace(/VECTOR\(768\)/gi, 'vector');
      sql = sql.replace(/DATABASE\s+"?radha_ai"?/gi, `DATABASE "${dbName}"`);
      
      // Comment out any HNSW index creations as they are unsupported without real pgvector C extension loaded
      sql = sql.split('\n').map(line => {
        if (line.toLowerCase().includes('using hnsw')) {
          return '-- ' + line;
        }
        return line;
      }).join('\n');

      await dbClient.query('BEGIN');
      try {
        await dbClient.query(sql);
        await dbClient.query('COMMIT');
      } catch (err: any) {
        await dbClient.query('ROLLBACK');
        console.error(`[db:setup FAILURE] Error in migration ${file}:`, err.message);
        throw err;
      }
    }

    console.log('[db:setup] All migrations applied successfully.');
  } catch (err: any) {
    console.error('\n[db:setup FAILURE] Database migrations failed:', err.message);
    process.exit(1);
  } finally {
    await dbClient.end();
  }

  // 4. Run seeding script
  try {
    await executeScript('seed-admin.ts');
    console.log('\n\x1b[32m[db:setup SUCCESS] Database has been successfully created, migrated, and seeded!\x1b[0m\n');
  } catch (err: any) {
    console.error('\n\x1b[31m[db:setup FAILURE] Seeding failed:\x1b[0m', err.message);
    process.exit(1);
  }
}

setup();
