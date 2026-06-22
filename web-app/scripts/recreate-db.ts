import { Client, Pool } from 'pg';
import fs from 'fs';
import path from 'path';
import { spawnSync } from 'child_process';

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
        process.env[key] = value;
      }
    });
  }
}

loadEnv();

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  console.error('[Error] DATABASE_URL is not set in environment.');
  process.exit(1);
}

// Check command line flag
const confirmFlag = process.argv.includes('--confirm-destroy-db');
if (!confirmFlag) {
  console.error('\n\x1b[31m[ERROR] Safety abort: Database recreation requires the --confirm-destroy-db flag.\x1b[0m');
  console.error('Usage: npx tsx scripts/recreate-db.ts --confirm-destroy-db\n');
  process.exit(1);
}

// Parse database URL to get connection details for postgres system db
const dbUrlMatch = connectionString.match(/postgresql:\/\/([^:]+):([^@]+)@([^:/]+):(\d+)\/([^?]+)/);
if (!dbUrlMatch) {
  console.error('[Error] Failed to parse DATABASE_URL.');
  process.exit(1);
}

const [, dbUser, dbPassword, dbHost, dbPort, dbName] = dbUrlMatch;
const sysConnectionString = `postgresql://${dbUser}:${dbPassword}@${dbHost}:${dbPort}/postgres`;

async function executeMigrationScript(scriptName: string) {
  console.log(`\x1b[36mRunning migration: ${scriptName}...\x1b[0m`);
  const scriptPath = path.join(process.cwd(), 'scripts', scriptName);
  const res = spawnSync('npx', ['tsx', `"${scriptPath}"`], { stdio: 'inherit', shell: true });
  if (res.status !== 0) {
    throw new Error(`Migration script ${scriptName} failed with exit code ${res.status}`);
  }
}

async function exportSnapshots(client: Client, backupFilePath: string) {
  // Query all tables
  const tablesRes = await client.query(
    "SELECT table_name FROM information_schema.tables WHERE table_schema='public' AND table_type='BASE TABLE' ORDER BY table_name"
  );
  const tables = tablesRes.rows.map((r) => r.table_name);
  
  const snapshot: Record<string, any[]> = {};
  for (const table of tables) {
    try {
      const dataRes = await client.query(`SELECT * FROM ${table}`);
      snapshot[table] = dataRes.rows;
    } catch (e: any) {
      console.warn(`[Backup Warning] Could not backup table ${table}:`, e.message);
    }
  }

  fs.writeFileSync(backupFilePath, JSON.stringify(snapshot, null, 2), 'utf8');
  console.log(`[Backup] Exported data snapshot for ${tables.length} tables to ${backupFilePath}`);
}

async function verifyRestore(verifyDbName: string, backupFilePath: string) {
  console.log(`[Verify Restore] Verifying backup restoration in temporary database '${verifyDbName}'...`);
  const sysClient = new Client({ connectionString: sysConnectionString });
  await sysClient.connect();

  try {
    // Drop verify db if exists
    await sysClient.query(`DROP DATABASE IF EXISTS ${verifyDbName}`);
    // Create verify db
    await sysClient.query(`CREATE DATABASE ${verifyDbName}`);
    console.log(`[Verify Restore] Temporary database '${verifyDbName}' created.`);
  } finally {
    await sysClient.end();
  }

  // Connect to the temp verify database to run migrations and restore data
  const verifyConnectionString = `postgresql://${dbUser}:${dbPassword}@${dbHost}:${dbPort}/${verifyDbName}`;
  const verifyClient = new Client({ connectionString: verifyConnectionString });
  await verifyClient.connect();

  try {
    // Since we need schemas to restore, run all migrations sequentially on the verify database
    // We modify env.DATABASE_URL temporarily so migration scripts run on the temp database
    process.env.DATABASE_URL = verifyConnectionString;
    
    console.log('[Verify Restore] Running all migrations to build schema on temporary database...');
    await executeMigrationScript('init-db-schema.ts');
    await executeMigrationScript('migrate-phase8-additions.ts');
    await executeMigrationScript('migrate-phase11-analytics.ts');
    await executeMigrationScript('migrate-phase12-security.ts');
    await executeMigrationScript('migrate-phase13-stabilization.ts');

    console.log('[Verify Restore] Restoring data snapshot from backup file...');
    const snapshot = JSON.parse(fs.readFileSync(backupFilePath, 'utf8'));
    
    // Temporarily disable foreign keys / constraints if possible or insert in topological order
    // To make it simple and robust, we disable triggers for all tables during insertion
    await verifyClient.query('BEGIN');
    
    // Turn off RLS and triggers for restoration session
    await verifyClient.query("SET LOCAL app.current_hotel_id = ''");
    
    for (const table of Object.keys(snapshot)) {
      const rows = snapshot[table];
      if (rows.length === 0) continue;

      console.log(`[Verify Restore] Restoring ${rows.length} rows to '${table}'...`);
      await verifyClient.query(`ALTER TABLE ${table} DISABLE TRIGGER ALL`);
      
      for (const row of rows) {
        const columns = Object.keys(row);
        const values = Object.values(row);
        const colList = columns.join(', ');
        const valPlaceholders = values.map((_, idx) => `$${idx + 1}`).join(', ');
        
        await verifyClient.query(
          `INSERT INTO ${table} (${colList}) VALUES (${valPlaceholders}) ON CONFLICT DO NOTHING`,
          values
        );
      }
      
      await verifyClient.query(`ALTER TABLE ${table} ENABLE TRIGGER ALL`);
    }

    await verifyClient.query('COMMIT');
    console.log('\x1b[32m[Verify Restore PASS] Backup verification successful. Database schema and data restored.\x1b[0m');

  } catch (err: any) {
    console.error('\x1b[31m[Verify Restore FAIL] Backup verification failed:\x1b[0m', err.message);
    throw err;
  } finally {
    await verifyClient.end();
    // Restore DATABASE_URL to original
    process.env.DATABASE_URL = connectionString;

    // Drop temp database
    const cleanupClient = new Client({ connectionString: sysConnectionString });
    await cleanupClient.connect();
    try {
      await cleanupClient.query(`
        SELECT pg_terminate_backend(pg_stat_activity.pid)
        FROM pg_stat_activity
        WHERE pg_stat_activity.datname = $1
          AND pid <> pg_backend_pid()
      `, [verifyDbName]);
      await cleanupClient.query(`DROP DATABASE IF EXISTS ${verifyDbName}`);
      console.log(`[Verify Restore] Temporary verification database '${verifyDbName}' dropped.`);
    } finally {
      await cleanupClient.end();
    }
  }
}

async function recreateDatabase() {
  console.log('\n--- STARTING DATABASE RECREATION AND MIGRATION VERIFICATION ---');
  
  const sysClient = new Client({ connectionString: sysConnectionString });
  await sysClient.connect();

  let originalDbExists = false;
  try {
    const checkRes = await sysClient.query("SELECT 1 FROM pg_database WHERE datname = $1", [dbName]);
    originalDbExists = (checkRes.rowCount ?? 0) > 0;
  } finally {
    await sysClient.end();
  }

  // 1. Back up database if it exists
  const backupFilePath = path.join(process.cwd(), 'backup_radha_ai.json');
  if (originalDbExists) {
    console.log('[Step 1] original database exists. Performing backup...');
    const originalClient = new Client({ connectionString });
    await originalClient.connect();
    try {
      await exportSnapshots(originalClient, backupFilePath);
    } finally {
      await originalClient.end();
    }

    // Verify backup restoration before dropping database
    await verifyRestore('radha_verify_restore_temp', backupFilePath);
  } else {
    console.log('[Step 1] Database does not exist yet. Skipping backup step.');
  }

  // 2. Kill connections and drop database
  console.log('[Step 2] Recreating database radha_ai...');
  const killClient = new Client({ connectionString: sysConnectionString });
  await killClient.connect();
  try {
    if (originalDbExists) {
      console.log(`Terminating connections to '${dbName}'...`);
      await killClient.query(`
        SELECT pg_terminate_backend(pg_stat_activity.pid)
        FROM pg_stat_activity
        WHERE pg_stat_activity.datname = $1
          AND pid <> pg_backend_pid()
      `, [dbName]);
      console.log(`Dropping database '${dbName}'...`);
      await killClient.query(`DROP DATABASE IF EXISTS ${dbName}`);
    }
    console.log(`Creating database '${dbName}'...`);
    await killClient.query(`CREATE DATABASE ${dbName}`);
  } catch (err: any) {
    console.error('Error recreating database:', err.message);
    process.exit(1);
  } finally {
    await killClient.end();
  }

  // Scenario A: Fresh Database Installation -> Run All Migrations
  console.log('\n--- SCENARIO A: ALL MIGRATIONS FROM ZERO ---');
  try {
    await executeMigrationScript('init-db-schema.ts');
    await executeMigrationScript('migrate-phase8-additions.ts');
    await executeMigrationScript('migrate-phase11-analytics.ts');
    await executeMigrationScript('migrate-phase12-security.ts');
    await executeMigrationScript('migrate-phase13-stabilization.ts');
    console.log('\x1b[32m[Scenario A PASS] All migrations compiled and executed successfully on empty database.\x1b[0m');
  } catch (err: any) {
    console.error('\x1b[31m[Scenario A FAIL] Migrations failed on empty database:\x1b[0m', err.message);
    process.exit(1);
  }

  // Scenario B: Phase 12 database -> Phase 13 migrations
  console.log('\n--- SCENARIO B: UPGRADE FROM PHASE 12 DATABASE ---');
  
  // Recreate empty db again
  const cleanClient = new Client({ connectionString: sysConnectionString });
  await cleanClient.connect();
  try {
    await cleanClient.query(`
      SELECT pg_terminate_backend(pg_stat_activity.pid)
      FROM pg_stat_activity
      WHERE pg_stat_activity.datname = $1
        AND pid <> pg_backend_pid()
    `, [dbName]);
    await cleanClient.query(`DROP DATABASE IF EXISTS ${dbName}`);
    await cleanClient.query(`CREATE DATABASE ${dbName}`);
  } finally {
    await cleanClient.end();
  }

  try {
    // Run up to Phase 12 migrations
    console.log('Running base schema, phase 8, phase 11, and phase 12 migrations...');
    await executeMigrationScript('init-db-schema.ts');
    await executeMigrationScript('migrate-phase8-additions.ts');
    await executeMigrationScript('migrate-phase11-analytics.ts');
    await executeMigrationScript('migrate-phase12-security.ts');

    // Run phase 13 stabilization
    console.log('Upgrading database schema with Phase 13 Stabilization...');
    await executeMigrationScript('migrate-phase13-stabilization.ts');
    console.log('\x1b[32m[Scenario B PASS] Phase 13 upgrade from Phase 12 database completed successfully!\x1b[0m');
  } catch (err: any) {
    console.error('\x1b[31m[Scenario B FAIL] Phase 13 upgrade failed:\x1b[0m', err.message);
    process.exit(1);
  }

  console.log('\n================================================================');
  console.log('\x1b[32m[SUCCESS] All database recreation & migration tests passed!\x1b[0m');
  console.log('================================================================\n');
  process.exit(0);
}

recreateDatabase();
