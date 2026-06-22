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

const dbUrl = process.env.DATABASE_URL;
if (!dbUrl) {
  console.error('[Backup Error] DATABASE_URL is not set.');
  process.exit(1);
}

// Backup Directory
const BACKUP_DIR = path.join(process.cwd(), 'backups');
if (!fs.existsSync(BACKUP_DIR)) {
  fs.mkdirSync(BACKUP_DIR, { recursive: true });
}

// Retention settings
const MAX_BACKUPS = 7;

function getPgDumpPath(): string {
  if (process.env.PG_DUMP_PATH) {
    return process.env.PG_DUMP_PATH;
  }
  
  // Standard Windows search paths for PostgreSQL installation
  if (process.platform === 'win32') {
    const defaultPaths = [
      'D:\\postgsql\\bin\\pg_dump.exe',
      'C:\\Program Files\\PostgreSQL\\16\\bin\\pg_dump.exe',
      'C:\\Program Files\\PostgreSQL\\15\\bin\\pg_dump.exe',
      'C:\\Program Files\\PostgreSQL\\14\\bin\\pg_dump.exe',
      'C:\\Program Files\\PostgreSQL\\13\\bin\\pg_dump.exe',
    ];
    for (const p of defaultPaths) {
      if (fs.existsSync(p)) {
        return `"${p}"`;
      }
    }
  }

  return 'pg_dump';
}

function getPgRestorePath(): string {
  if (process.env.PG_RESTORE_PATH) {
    return process.env.PG_RESTORE_PATH;
  }
  
  // Standard Windows search paths for PostgreSQL installation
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

async function runBackup() {
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupFileName = `backup-${timestamp}.dump`;
  const backupFilePath = path.join(BACKUP_DIR, backupFileName);
  
  const pgDump = getPgDumpPath();
  const pgRestore = getPgRestorePath();

  console.log(`[Backup Start] Target destination: ${backupFilePath}`);
  
  try {
    // Strip schema query param since pg_dump/pg_restore don't support it
    const cleanUrl = new URL(dbUrl!);
    cleanUrl.searchParams.delete('schema');
    const targetDbUrl = cleanUrl.toString();

    // Run pg_dump command with custom binary format
    const cmd = `${pgDump} --dbname="${targetDbUrl}" -F c -f "${backupFilePath}"`;
    console.log(`Executing backup command...`);
    execSync(cmd, { stdio: 'inherit' });
    
    console.log('[Backup Created] Verifying integrity of backup file...');
    
    // 1. Verify file exists and is non-empty
    if (!fs.existsSync(backupFilePath)) {
      throw new Error('Backup file does not exist after pg_dump execution.');
    }
    
    const stats = fs.statSync(backupFilePath);
    if (stats.size === 0) {
      throw new Error('Backup file is empty (0 bytes).');
    }
    
    console.log(`Backup file size: ${(stats.size / 1024 / 1024).toFixed(2)} MB`);
    
    // 2. Verify archive validity using pg_restore -l (list table of contents)
    const listCmd = `${pgRestore} -l "${backupFilePath}"`;
    console.log(`Running restore-verify list check...`);
    execSync(listCmd, { stdio: 'ignore' });
    
    console.log('[Backup Verified] Integrity check PASSED successfully.');
    
    // 3. Retention Cleanup: delete older backups
    cleanOldBackups();
    
    console.log('[Backup Success] Process completed.');
  } catch (err) {
    console.error('[Backup Failed] Critical error during backup/verification:', err);
    process.exit(1);
  }
}

function cleanOldBackups() {
  console.log('[Retention Clean] Checking for old backups...');
  const files = fs.readdirSync(BACKUP_DIR)
    .filter(f => f.startsWith('backup-') && f.endsWith('.dump'))
    .map(f => ({
      name: f,
      path: path.join(BACKUP_DIR, f),
      ctime: fs.statSync(path.join(BACKUP_DIR, f)).ctimeMs
    }))
    .sort((a, b) => b.ctime - a.ctime); // newest first

  if (files.length > MAX_BACKUPS) {
    const toDelete = files.slice(MAX_BACKUPS);
    console.log(`Found ${files.length} backups. Retention limit is ${MAX_BACKUPS}. Deleting ${toDelete.length} old backups...`);
    for (const f of toDelete) {
      console.log(`Deleting old backup: ${f.name}`);
      fs.unlinkSync(f.path);
    }
  } else {
    console.log(`Found ${files.length} backups. No cleanup needed.`);
  }
}

runBackup();
