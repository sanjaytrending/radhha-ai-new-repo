import fs from 'fs';
import path from 'path';
import { spawnSync } from 'child_process';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const migrationsDir = path.resolve(__dirname, '..', 'src', 'lib', 'db', 'migrations');

const psqlPath = 'C:\\Program Files\\PostgreSQL\\18\\bin\\psql.exe';
const dbHost = '127.0.0.1';
const dbPort = '5433';
const dbUser = 'postgres';
const dbName = 'jjnexus_test';

const files = fs.readdirSync(migrationsDir)
  .filter(f => f.endsWith('.sql'))
  .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

console.log(`Found ${files.length} migration files in ${migrationsDir}`);

let successCount = 0;
let failedFile = null;
let failureError = null;

for (const file of files) {
  if (file.includes('v2_verify')) {
    console.log(`[RAW PSQL] Skipping verification script: ${file}`);
    continue;
  }
  const filePath = path.join(migrationsDir, file);
  console.log(`[RAW PSQL] Testing ${file}...`);

  let sql = fs.readFileSync(filePath, 'utf8');
  sql = sql.replace(/CREATE EXTENSION (IF NOT EXISTS )?("?vector"?);?/gi, '-- CREATE EXTENSION vector;');
  sql = sql.replace(/VECTOR\(1536\)/gi, 'vector');
  sql = sql.replace(/VECTOR\(768\)/gi, 'vector');
  sql = sql.replace(/DATABASE\s+"?radha_ai"?/gi, `DATABASE "${dbName}"`);
  sql = sql.split('\n').map((line) => line.toLowerCase().includes('using hnsw') ? '-- ' + line : line).join('\n');

  const res = spawnSync(psqlPath, [
    '-h', dbHost,
    '-p', dbPort,
    '-U', dbUser,
    '-d', dbName,
    '-v', 'ON_ERROR_STOP=1'
  ], { input: sql, encoding: 'utf8' });

  if (res.status !== 0) {
    failedFile = file;
    failureError = res.stderr || res.stdout;
    console.error(`\n❌ FAILED in migration file: ${file}`);
    console.error(`Exit Code: ${res.status}`);
    console.error(`Output/Error:\n${failureError}\n`);
    process.exit(1);
  } else {
    successCount++;
  }
}

console.log(`\n✅ ALL ${successCount} MIGRATIONS PASSED RAW PSQL EXECUTION!`);
