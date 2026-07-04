import { Pool } from 'pg';
import fs from 'fs';
import path from 'path';

function loadEnv() {
  const envPath = path.join(process.cwd(), '.env');
  console.log('DEBUG in loadEnv, envPath:', envPath, 'exists:', fs.existsSync(envPath));
  if (fs.existsSync(envPath)) {
    const content = fs.readFileSync(envPath, 'utf8');
    console.log('DEBUG content length:', content.length, 'first 50 chars:', JSON.stringify(content.slice(0, 50)));
    let matchCount = 0;
    const linesArr = content.split('\n');
    console.log('DEBUG line[1]:', JSON.stringify(linesArr[1]));
    console.log('DEBUG test match on line[1]:', linesArr[1].match(/^\s*([\w.-]+)\s*=\s*(.*)?\\s*$/));
    linesArr.forEach((line) => {
      const match = line.match(/^\s*([\w.-]+)\s*=\s*(.*)?\\s*$/);
      if (match) {
        matchCount++;
        const key = match[1];
        let value = match[2] || '';
        if (value.startsWith('"') && value.endsWith('"')) value = value.substring(1, value.length - 1);
        if (value.startsWith("'") && value.endsWith("'")) value = value.substring(1, value.length - 1);
        process.env[key] = value;
      }
    });
    console.log('DEBUG matchCount:', matchCount);
  }
}

loadEnv();

console.log('DEBUG cwd:', process.cwd());
console.log('DEBUG envPath exists:', fs.existsSync(path.join(process.cwd(), '.env')));
console.log('DEBUG DATABASE_URL:', process.env.DATABASE_URL);

const originalConnectionString = process.env.DATABASE_URL;
if (!originalConnectionString) {
  console.error('[Migration Error] DATABASE_URL is not set.');
  process.exit(1);
}

let connectionString = originalConnectionString;
if (connectionString.includes('localhost') || connectionString.includes('127.0.0.1')) {
  console.log('Connecting as postgres superuser for local migration...');
  connectionString = 'postgresql://postgres:password@localhost:5432/radha_ai';
}

const pool = new Pool({ connectionString });

async function runMigration() {
  const client = await pool.connect();
  try {
    console.log('[Migration Start] Applying Phase 4 Code Scans Migration (051)...');
    
    const sqlPath = path.join(process.cwd(), 'src/lib/db/migrations/051_code_scans.sql');
    if (!fs.existsSync(sqlPath)) {
      throw new Error(`Migration file not found at: ${sqlPath}`);
    }
    const sqlContent = fs.readFileSync(sqlPath, 'utf8');

    await client.query('BEGIN');
    
    console.log('Executing DDL commands...');
    await client.query(sqlContent);

    await client.query('COMMIT');
    console.log('[Migration Completed] Successfully applied Code Scans migration (051).');
  } catch (err: any) {
    await client.query('ROLLBACK');
    console.error('[Migration Failed] Error executing Code Scans DDL:', err.message);
    process.exit(1);
  } finally {
    client.release();
    await pool.end();
  }
}

runMigration();
