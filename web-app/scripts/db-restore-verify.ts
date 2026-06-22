import { Client } from 'pg';
import { execSync } from 'child_process';
import fs from 'fs';
import path from 'path';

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
  console.error('[Verify Restore] DATABASE_URL is not set.');
  process.exit(1);
}

// Locate latest backup
const BACKUP_DIR = path.join(process.cwd(), 'backups');
if (!fs.existsSync(BACKUP_DIR)) {
  console.error('[Verify Restore] Backups directory not found. Please run backup first.');
  process.exit(1);
}

const backupFiles = fs.readdirSync(BACKUP_DIR)
  .filter(f => f.startsWith('backup-') && f.endsWith('.dump'))
  .map(f => ({
    name: f,
    path: path.join(BACKUP_DIR, f),
    ctime: fs.statSync(path.join(BACKUP_DIR, f)).ctimeMs
  }))
  .sort((a, b) => b.ctime - a.ctime); // newest first

if (backupFiles.length === 0) {
  console.error('[Verify Restore] No backup .dump files found in backups directory.');
  process.exit(1);
}

const latestBackup = backupFiles[0];
console.log(`[Verify Restore] Selected latest backup file for verification: ${latestBackup.name}`);

// Parse connection URL
const dbUrlMatch = connectionString.match(/postgresql:\/\/([^:]+):([^@]+)@([^:/]+):(\d+)\/([^?]+)/);
if (!dbUrlMatch) {
  console.error('[Verify Restore] Failed to parse DATABASE_URL.');
  process.exit(1);
}

const [, dbUser, dbPassword, dbHost, dbPort, dbName] = dbUrlMatch;
const sysConnectionString = `postgresql://${dbUser}:${dbPassword}@${dbHost}:${dbPort}/postgres`;
const tempDbName = 'radha_restore_verify_temp';
const tempConnectionString = `postgresql://${dbUser}:${dbPassword}@${dbHost}:${dbPort}/${tempDbName}`;

function getPgRestorePath(): string {
  if (process.env.PG_RESTORE_PATH) {
    return process.env.PG_RESTORE_PATH;
  }
  
  if (process.platform === 'win32') {
    const defaultPaths = [
      'D:\\postgsql\\bin\\pg_restore.exe',
      'C:\\Program Files\\PostgreSQL\\16\\bin\\pg_restore.exe',
      'C:\\Program Files\\PostgreSQL\\15\\bin\\pg_restore.exe',
      'C:\\Program Files\\PostgreSQL\\14\\bin\\pg_restore.exe',
      'C:\\Program Files\\PostgreSQL\\13\\bin\\pg_restore.exe',
    ];
    for (const p of defaultPaths) {
      if (fs.existsSync(p)) {
        return `"${p}"`;
      }
    }
  }

  return 'pg_restore';
}

async function verifyRestore() {
  console.log('[Verify Restore] Preparing temporary database for restoration testing...');
  const sysClient = new Client({ connectionString: sysConnectionString });
  await sysClient.connect();

  try {
    // Terminate connections and drop the database if exists
    await sysClient.query(`
      SELECT pg_terminate_backend(pg_stat_activity.pid)
      FROM pg_stat_activity
      WHERE pg_stat_activity.datname = $1
        AND pid <> pg_backend_pid()
    `, [tempDbName]);

    await sysClient.query(`DROP DATABASE IF EXISTS ${tempDbName}`);
    await sysClient.query(`CREATE DATABASE ${tempDbName}`);
    console.log(`[Verify Restore] Temporary database '${tempDbName}' created.`);
  } catch (err: any) {
    console.error('[Verify Restore] Failed to recreate temporary database:', err.message);
    await sysClient.end();
    process.exit(1);
  } finally {
    await sysClient.end();
  }

  const pgRestore = getPgRestorePath();
  try {
    // Run pg_restore into temp database (using -O to skip ownership issues if roles differ)
    const restoreCmd = `${pgRestore} --dbname="${tempConnectionString}" -O "${latestBackup.path}"`;
    console.log(`Restoring backup via pg_restore...`);
    execSync(restoreCmd, { stdio: 'inherit' });
    console.log('[Verify Restore] pg_restore completed successfully.');

    // Now validate the schema and content in the restored temp database
    const verifyClient = new Client({ connectionString: tempConnectionString });
    await verifyClient.connect();

    console.log('\n--- RESTORE INTEGRITY & SCHEMA VALIDATION ---');
    let overallPassed = true;

    // 1. Check table existence
    const expectedTables = [
      'users', 'bookings', 'conversations', 'messages', 'guests', 
      'user_sessions', 'security_events', 'rate_limits', 'audit_logs', 'whatsapp_webhook_replay'
    ];
    
    console.log('1. Checking for core tables...');
    for (const table of expectedTables) {
      const tableRes = await verifyClient.query(
        "SELECT 1 FROM information_schema.tables WHERE table_schema='public' AND table_name=$1",
        [table]
      );
      if ((tableRes.rowCount ?? 0) > 0) {
        console.log(`  [PASS] Table exists: ${table}`);
      } else {
        console.error(`  [FAIL] Missing Table: ${table}`);
        overallPassed = false;
      }
    }

    // 2. Check Row-Level Security (RLS) Status
    console.log('\n2. Checking Row-Level Security (RLS) status...');
    const rlsQuery = `
      SELECT tablename, rowsecurity 
      FROM pg_tables 
      WHERE schemaname = 'public' 
        AND tablename IN ('user_sessions', 'security_events', 'rate_limits', 'audit_logs', 'whatsapp_webhook_replay', 'bookings', 'rooms', 'room_blocks')
    `;
    const rlsRes = await verifyClient.query(rlsQuery);
    rlsRes.rows.forEach((row) => {
      if (row.rowsecurity) {
        console.log(`  [PASS] RLS enabled: ${row.tablename}`);
      } else {
        console.error(`  [FAIL] RLS DISABLED: ${row.tablename}`);
        overallPassed = false;
      }
    });

    // 3. Check Critical New Indexes (Phase 16.2A indexes)
    console.log('\n3. Checking for Phase 16.2A critical database indexes...');
    const expectedIndexes = [
      'idx_conversations_updated_at',
      'idx_messages_timestamp',
      'idx_bookings_status',
      'idx_guests_phone'
    ];
    
    const indexesQuery = `
      SELECT indexname 
      FROM pg_indexes 
      WHERE schemaname = 'public'
    `;
    const indexRes = await verifyClient.query(indexesQuery);
    const indexNames = indexRes.rows.map((row: any) => row.indexname);

    for (const idx of expectedIndexes) {
      if (indexNames.includes(idx)) {
        console.log(`  [PASS] Index verified: ${idx}`);
      } else {
        console.error(`  [FAIL] Missing Index: ${idx}`);
        overallPassed = false;
      }
    }

    await verifyClient.end();

    if (overallPassed) {
      console.log('\n\x1b[32m[RESTORE VERIFICATION SUCCESS] Backup is valid, schema & RLS policies verified.\x1b[0m\n');
    } else {
      throw new Error('Integrity validation failed on restored database schema.');
    }

  } catch (err: any) {
    console.error('\n\x1b[31m[RESTORE VERIFICATION FAILED] Error during restore verification:\x1b[0m', err.message);
    process.exit(1);
  } finally {
    // Cleanup temporary database
    console.log('[Verify Restore] Cleaning up temporary database...');
    const cleanupClient = new Client({ connectionString: sysConnectionString });
    await cleanupClient.connect();
    try {
      await cleanupClient.query(`
        SELECT pg_terminate_backend(pg_stat_activity.pid)
        FROM pg_stat_activity
        WHERE pg_stat_activity.datname = $1
          AND pid <> pg_backend_pid()
      `, [tempDbName]);
      await cleanupClient.query(`DROP DATABASE IF EXISTS ${tempDbName}`);
      console.log(`[Verify Restore] Temporary verification database '${tempDbName}' dropped.`);
    } catch (cleanupErr: any) {
      console.error('[Verify Restore] Cleanup failed to drop temp database:', cleanupErr.message);
    } finally {
      await cleanupClient.end();
    }
  }
}

verifyRestore();
