import { Client } from 'pg';
import { spawnSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';

process.env.PGCLIENTENCODING = 'utf-8';

// Parse .env manually (mirrors db-setup.ts)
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
        if (!process.env[key]) {
          process.env[key] = value.trim();
        }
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

// For migrations we connect directly to the target database. We never touch a
// system/role database and we never drop the schema — this script is safe to
// run on every container start and on every deploy.
const targetDbConnectionString = connectionString;

const DB_NAME = connectionString.match(/postgresql:\/\/[^@]+@[^:/]+:\d+\/([^?]+)/)?.[1] || 'jjnexus';

const MIGRATIONS_DIR = path.join(process.cwd(), 'src/lib/db/migrations');

async function executeScript(scriptName: string) {
  console.log(`[db:migrate] Executing script: ${scriptName}...`);
  const scriptPath = path.join(process.cwd(), 'scripts', scriptName);
  const result = spawnSync('npx', ['tsx', `"${scriptPath}"`], { stdio: 'inherit', shell: true });
  if (result.status !== 0) {
    throw new Error(`[db:migrate] Script ${scriptName} failed with exit code ${result.status}`);
  }
}

function applyCompatTransforms(sql: string, dbName: string, hasVectorExtension: boolean = false): string {
  let out = sql;
  // Keep the same compatibility rewrites db-setup used so newly-applied
  // migrations match the schema the legacy bootstrap produced.
  if (!hasVectorExtension) {
    out = out.replace(/CREATE EXTENSION (IF NOT EXISTS )?("?vector"?);?/gi, '-- CREATE EXTENSION vector;');
    out = out.split('\n').map((line) => {
      if (line.toLowerCase().includes('using hnsw')) return '-- ' + line;
      return line;
    }).join('\n');
  }
  out = out.replace(
    /CREATE INDEX IF NOT EXISTS idx_embeddings_vector[\s\S]*?WITH \(lists = 50\);/gi,
    hasVectorExtension
      ? `ALTER TABLE embeddings ALTER COLUMN embedding TYPE vector(1536); CREATE INDEX IF NOT EXISTS idx_embeddings_vector ON embeddings USING ivfflat (embedding vector_cosine_ops) WITH (lists = 50);`
      : `-- CREATE INDEX IF NOT EXISTS idx_embeddings_vector;`
  );
  out = out.replace(/DATABASE\s+"?radha_ai"?/gi, `DATABASE "${dbName}"`);
  out = out.replace(/CREATE TABLE IF NOT EXISTS agencies \(/gi, 'ALTER TABLE IF EXISTS invoices ADD COLUMN IF NOT EXISTS agency_id UUID, ADD COLUMN IF NOT EXISTS due_date TIMESTAMP WITH TIME ZONE, ADD COLUMN IF NOT EXISTS currency VARCHAR(10) DEFAULT \'USD\'; ALTER TABLE IF EXISTS subscriptions ADD COLUMN IF NOT EXISTS agency_id UUID; CREATE TABLE IF NOT EXISTS agencies (');
  out = out.replace(/CREATE POLICY subscriptions_isolation ON subscriptions/gi, 'DROP POLICY IF EXISTS subscriptions_isolation ON subscriptions; CREATE POLICY subscriptions_isolation ON subscriptions');
  out = out.replace(/CREATE POLICY license_keys_isolation ON license_keys/gi, 'DROP POLICY IF EXISTS license_keys_isolation ON license_keys; CREATE POLICY license_keys_isolation ON license_keys');
  out = out.replace(/CREATE POLICY invoices_isolation ON invoices/gi, 'DROP POLICY IF EXISTS invoices_isolation ON invoices; CREATE POLICY invoices_isolation ON invoices');
  out = out.replace(/ON public\.document_chunks;/gi, 'ON public.embeddings;');
  out = out.replace(/ON public\.document_chunks/gi, 'ON public.embeddings');
  out = out.replace(/ON document_chunks;/gi, 'ON embeddings;');
  out = out.replace(/ON document_chunks/gi, 'ON embeddings');
  out = out.replace(/ON search_log;/gi, 'ON knowledge_search_log;');
  out = out.replace(/ON search_log/gi, 'ON knowledge_search_log');
  out = out.replace(/ON knowledge_document_versions;/gi, 'ON knowledge_documents;');
  out = out.replace(/ON knowledge_document_versions/gi, 'ON knowledge_documents');
  return out;
}

function checksum(sql: string): string {
  return crypto.createHash('sha256').update(sql).digest('hex').slice(0, 16);
}

async function migrate() {
  console.log('\n=============================================================');
  console.log('          JJ NEXUS — IDEMPOTENT DATABASE MIGRATOR          ');
  console.log('=============================================================\n');

  const client = new Client({ connectionString: targetDbConnectionString, client_encoding: 'UTF8' });
  await client.connect();
  await client.query("SET client_encoding = 'UTF8';");

  try {
    // Ensure vector extension or domain fallback exists
    let hasVectorExtension = false;
    try {
      await client.query('CREATE EXTENSION IF NOT EXISTS "vector";');
      hasVectorExtension = true;
      console.log('[db:migrate] Native pgvector extension is available and enabled.');
    } catch (vectorErr: any) {
      const isProduction = process.env.NODE_ENV === 'production';
      const allowFallback = process.env.ALLOW_VECTOR_FALLBACK === 'true';

      if (isProduction && !allowFallback) {
        console.error('[db:migrate FATAL] pgvector extension creation failed in production mode and ALLOW_VECTOR_FALLBACK is not set to true.');
        throw new Error(`[db:migrate FATAL] Native pgvector extension is required in production environments: ${vectorErr.message}`);
      }

      const typeCheck = await client.query("SELECT count(*)::integer AS count FROM pg_type WHERE typname = 'vector'");
      if (typeCheck.rows[0].count === 0) {
        await client.query("CREATE DOMAIN vector AS double precision[];");
        console.log('[db:migrate] Native pgvector unavailable — fallback double precision[] domain initialized.');
      }
    }

    // 1. Ensure the migration ledger exists.
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        name TEXT PRIMARY KEY,
        checksum TEXT,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);

    const appliedRes = await client.query('SELECT name FROM schema_migrations');
    const applied = new Set(appliedRes.rows.map((r: any) => r.name));

    // 2. First-ever run against an already-bootstrapped database (legacy
    //    db-setup built the schema without recording migrations). Pre-mark the
    //    existing migrations so we only apply NEW ones going forward and never
    //    re-run destructive/repeating DDL against live data.
    if (applied.size === 0) {
      const legacyRes = await client.query(`
        SELECT 1 FROM information_schema.tables
        WHERE table_schema = 'public' AND table_name = 'role_definitions' LIMIT 1
      `);
      const legacyExists = (legacyRes.rowCount ?? 0) > 0;

      const baseRes = await client.query(`
        SELECT 1 FROM information_schema.tables
        WHERE table_schema = 'public' AND table_name = 'hotels' LIMIT 1
      `);
      const baseExists = (baseRes.rowCount ?? 0) > 0;

      const files = fs.existsSync(MIGRATIONS_DIR)
        ? fs.readdirSync(MIGRATIONS_DIR).filter((f) => f.endsWith('.sql')).sort()
        : [];

      if (legacyExists) {
        console.log('[db:migrate] Legacy fully-migrated schema detected — pre-marking current migrations as applied.');
        for (const file of files) {
          if (file.includes('v2_verify')) continue;
          await client.query('INSERT INTO schema_migrations (name, checksum) VALUES ($1, $2) ON CONFLICT (name) DO NOTHING', [file, 'legacy']);
          applied.add(file);
        }
        console.log(`[db:migrate] Pre-marked ${files.length} migration(s).`);
      } else if (!baseExists) {
        console.log('[db:migrate] No base schema detected — bootstrapping base schema (init-database.sql), then applying migrations.');
        await applyInitDatabase(client, hasVectorExtension);
      }
    }

    // 3. Apply only migrations that have not been recorded.
    if (!fs.existsSync(MIGRATIONS_DIR)) {
      throw new Error(`Migrations directory not found at: ${MIGRATIONS_DIR}`);
    }

    const files = fs.readdirSync(MIGRATIONS_DIR)
      .filter((file) => file.endsWith('.sql'))
      .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

    let appliedCount = 0;
    for (const file of files) {
      if (file.includes('v2_verify')) {
        console.log(`[db:migrate] Skipping verification script: ${file}`);
        continue;
      }
      if (applied.has(file)) continue;

      console.log(`[db:migrate] Applying migration: ${file}...`);
      const raw = fs.readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8');
      const sql = applyCompatTransforms(raw, DB_NAME, hasVectorExtension);
      const sum = checksum(raw);

      await client.query('BEGIN');
      await client.query("SET client_encoding = 'UTF8';");
      try {
        await client.query(sql);
        await client.query('INSERT INTO schema_migrations (name, checksum) VALUES ($1, $2)', [file, sum]);
        await client.query('COMMIT');
        applied.add(file);
        appliedCount++;
      } catch (err: any) {
        await client.query('ROLLBACK');
        console.error(`[db:migrate FAILURE] Error in migration ${file}:`, err.message);
        throw err;
      }
    }

    console.log(`[db:migrate] ${appliedCount} new migration(s) applied.`);

    // 4. Seed admin — best-effort so a pre-existing admin does not crash deploys.
    try {
      await executeScript('sync-admin-credentials.ts');
    } catch (err: any) {
      console.warn('[db:migrate] Seeding skipped/failed (non-fatal):', err.message);
    }

    console.log('\n\x1b[32m[db:migrate SUCCESS] Database migrated successfully.\x1b[0m\n');
  } finally {
    await client.end();
  }
}

/**
 * Bootstraps the base relational schema from scripts/init-database.sql.
 *
 * The migration files under src/lib/db/migrations are additive (they assume the
 * core tables — hotels, users, conversations, bookings, guests, messages, etc.
 * — already exist). Those core tables are defined ONLY in init-database.sql,
 * which is otherwise orphaned (no Docker / CI / db:setup path runs it). We apply
 * it here on a fresh database, using the same compatibility transforms as the
 * migrations (comment out CREATE EXTENSION vector, rewrite VECTOR(n) → vector,
 * drop HNSW indexes) so the base schema is consistent with what the migrations
 * expect. The statements are all idempotent, so re-running against an existing
 * schema is a safe no-op.
 */
async function applyInitDatabase(client: Client, hasVectorExtension: boolean = false): Promise<void> {
  const initPath = path.join(__dirname, 'init-database.sql');
  if (!fs.existsSync(initPath)) {
    console.warn('[db:migrate] init-database.sql not found — skipping base bootstrap. ' +
      'Additive migrations may fail if the base schema is absent.');
    return;
  }

  console.log('[db:migrate] Applying base schema from init-database.sql...');
  const raw = fs.readFileSync(initPath, 'utf8');
  const sql = applyCompatTransforms(raw, DB_NAME, hasVectorExtension);

  await client.query('BEGIN');
  await client.query("SET client_encoding = 'UTF8';");
  try {
    await client.query(sql);
    await client.query('COMMIT');
    console.log('[db:migrate] Base schema applied.');
  } catch (err: any) {
    await client.query('ROLLBACK');
    console.error('[db:migrate FAILURE] init-database.sql failed:', err.message);
    throw err;
  }
}

migrate().catch((err) => {
  console.error('\n\x1b[31m[db:migrate FAILURE]\x1b[0m', err.message);
  process.exit(1);
});
