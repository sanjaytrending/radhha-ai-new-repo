import { Pool } from 'pg';
import fs from 'fs';
import path from 'path';

// ── ENV loader (same as init-db-schema.ts) ──────────────────────────────────
function loadEnv() {
  const envPath = path.join(process.cwd(), '.env');
  if (fs.existsSync(envPath)) {
    const content = fs.readFileSync(envPath, 'utf8');
    content.split('\n').forEach((line) => {
      const match = line.match(/^\s*([\w.-]+)\s*=\s*(.*)?$/);
      if (match) {
        const key = match[1];
        let value = match[2] || '';
        if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
          value = value.substring(1, value.length - 1);
        }
        process.env[key] = value;
      }
    });
  }
}

loadEnv();

const originalConnectionString = process.env.DATABASE_URL;
if (!originalConnectionString) {
  console.error('[Error] DATABASE_URL is not set.');
  process.exit(1);
}

let connectionString = originalConnectionString;
if (connectionString.includes('localhost') || connectionString.includes('127.0.0.1')) {
  console.log('Connecting as postgres superuser for local migration...');
  connectionString = 'postgresql://postgres:password@localhost:5432/radha_ai';
}

const pool = new Pool({ connectionString });

// ── Helpers ─────────────────────────────────────────────────────────────────

async function columnExists(client: any, table: string, column: string): Promise<boolean> {
  const res = await client.query(
    `SELECT 1 FROM information_schema.columns WHERE table_name = $1 AND column_name = $2 LIMIT 1`,
    [table, column]
  );
  return (res.rowCount ?? 0) > 0;
}

async function tableExists(client: any, table: string): Promise<boolean> {
  const res = await client.query(
    `SELECT 1 FROM information_schema.tables WHERE table_name = $1 AND table_schema = 'public' LIMIT 1`,
    [table]
  );
  return (res.rowCount ?? 0) > 0;
}

async function indexExists(client: any, indexName: string): Promise<boolean> {
  const res = await client.query(
    `SELECT 1 FROM pg_indexes WHERE indexname = $1 LIMIT 1`,
    [indexName]
  );
  return (res.rowCount ?? 0) > 0;
}

async function hasPgvectorExtension(client: any): Promise<boolean> {
  const res = await client.query(
    `SELECT 1 FROM pg_extension WHERE extname = 'vector' LIMIT 1`
  );
  return (res.rowCount ?? 0) > 0;
}

async function addColumnIfNotExists(
  client: any,
  table: string,
  column: string,
  definition: string
): Promise<void> {
  if (await columnExists(client, table, column)) {
    console.log(`  ✓ ${table}.${column} already exists`);
    return;
  }
  await client.query(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  console.log(`  + ${table}.${column} added`);
}

// ── Main Migration ──────────────────────────────────────────────────────────

async function migrate() {
  const client = await pool.connect();
  try {
    console.log('\n═══════════════════════════════════════════════════════════');
    console.log('  RAG Pipeline Migration — Enterprise Phase 2');
    console.log('═══════════════════════════════════════════════════════════\n');

    await client.query('BEGIN');

    // ── 1. Extend knowledge_documents ────────────────────────────────────

    console.log('[1/6] Extending knowledge_documents table...');

    await addColumnIfNotExists(client, 'knowledge_documents', 'status', `VARCHAR(50) DEFAULT 'pending'`);
    await addColumnIfNotExists(client, 'knowledge_documents', 'checksum', `VARCHAR(64)`);
    await addColumnIfNotExists(client, 'knowledge_documents', 'file_size_bytes', `INTEGER`);
    await addColumnIfNotExists(client, 'knowledge_documents', 'chunk_count', `INTEGER DEFAULT 0`);
    await addColumnIfNotExists(client, 'knowledge_documents', 'embedding_count', `INTEGER DEFAULT 0`);
    await addColumnIfNotExists(client, 'knowledge_documents', 'processing_started_at', `TIMESTAMPTZ`);
    await addColumnIfNotExists(client, 'knowledge_documents', 'processing_completed_at', `TIMESTAMPTZ`);
    await addColumnIfNotExists(client, 'knowledge_documents', 'processing_time_ms', `INTEGER`);
    await addColumnIfNotExists(client, 'knowledge_documents', 'embedding_provider', `VARCHAR(50)`);
    await addColumnIfNotExists(client, 'knowledge_documents', 'embedding_model', `VARCHAR(100)`);
    await addColumnIfNotExists(client, 'knowledge_documents', 'embedding_dimension', `INTEGER`);
    await addColumnIfNotExists(client, 'knowledge_documents', 'error_message', `TEXT`);
    await addColumnIfNotExists(client, 'knowledge_documents', 'last_retry_at', `TIMESTAMPTZ`);
    await addColumnIfNotExists(client, 'knowledge_documents', 'updated_at', `TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP`);
    await addColumnIfNotExists(client, 'knowledge_documents', 'metadata', `JSONB DEFAULT '{}'::jsonb`);

    // Relax the type CHECK constraint to support all document types
    // Drop old constraint if it exists, recreate with expanded values
    try {
      await client.query(`ALTER TABLE knowledge_documents DROP CONSTRAINT IF EXISTS knowledge_documents_type_check`);
      await client.query(`
        ALTER TABLE knowledge_documents ADD CONSTRAINT knowledge_documents_type_check
        CHECK (type IN ('pdf', 'menu', 'policy', 'sop', 'correction', 'txt', 'md', 'csv', 'json', 'image', 'docx'))
      `);
      console.log('  + type CHECK constraint relaxed');
    } catch (e: any) {
      console.log(`  ~ type CHECK constraint: ${e.message}`);
    }

    // ── 2. Extend embeddings ─────────────────────────────────────────────

    console.log('\n[2/6] Extending embeddings table...');

    await addColumnIfNotExists(client, 'embeddings', 'page_number', `INTEGER`);
    await addColumnIfNotExists(client, 'embeddings', 'heading', `TEXT`);
    await addColumnIfNotExists(client, 'embeddings', 'section', `TEXT`);
    await addColumnIfNotExists(client, 'embeddings', 'paragraph_index', `INTEGER`);
    await addColumnIfNotExists(client, 'embeddings', 'token_count', `INTEGER`);
    await addColumnIfNotExists(client, 'embeddings', 'embedding_version', `INTEGER DEFAULT 1`);
    await addColumnIfNotExists(client, 'embeddings', 'checksum', `VARCHAR(64)`);

    // Relax the source_type CHECK constraint
    try {
      await client.query(`ALTER TABLE embeddings DROP CONSTRAINT IF EXISTS embeddings_source_type_check`);
      await client.query(`
        ALTER TABLE embeddings ADD CONSTRAINT embeddings_source_type_check
        CHECK (source_type IN ('pdf', 'menu', 'policy', 'sop', 'correction', 'txt', 'md', 'csv', 'json', 'image', 'docx'))
      `);
      console.log('  + source_type CHECK constraint relaxed');
    } catch (e: any) {
      console.log(`  ~ source_type CHECK constraint: ${e.message}`);
    }

    // ── 3. Create knowledge_document_versions ────────────────────────────

    console.log('\n[3/6] Creating knowledge_document_versions table...');

    if (await tableExists(client, 'knowledge_document_versions')) {
      console.log('  ✓ knowledge_document_versions already exists');
    } else {
      await client.query(`
        CREATE TABLE knowledge_document_versions (
          id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
          document_id UUID NOT NULL REFERENCES knowledge_documents(id) ON DELETE CASCADE,
          hotel_id UUID NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
          version INTEGER NOT NULL,
          title VARCHAR(255) NOT NULL,
          content TEXT,
          file_url TEXT,
          checksum VARCHAR(64),
          file_size_bytes INTEGER,
          chunk_count INTEGER DEFAULT 0,
          embedding_provider VARCHAR(50),
          embedding_model VARCHAR(100),
          embedding_dimension INTEGER,
          created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
          created_by UUID REFERENCES users(id) ON DELETE SET NULL,
          UNIQUE(document_id, version)
        )
      `);
      console.log('  + knowledge_document_versions created');
    }

    // ── 4. Create search_log ─────────────────────────────────────────────

    console.log('\n[4/6] Creating search_log table...');

    if (await tableExists(client, 'search_log')) {
      console.log('  ✓ search_log already exists');
    } else {
      await client.query(`
        CREATE TABLE search_log (
          id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
          hotel_id UUID NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
          query TEXT NOT NULL,
          top_document_id UUID REFERENCES knowledge_documents(id) ON DELETE SET NULL,
          top_score DECIMAL(6,4),
          result_count INTEGER NOT NULL DEFAULT 0,
          embedding_cost DECIMAL(10,8),
          latency_ms INTEGER,
          source VARCHAR(50) NOT NULL DEFAULT 'dashboard',
          created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
        )
      `);
      console.log('  + search_log created');
    }

    // ── 5. Verify / create HNSW index ────────────────────────────────────

    console.log('\n[5/6] Checking pgvector HNSW index...');

    const hasPgvector = await hasPgvectorExtension(client);
    if (hasPgvector) {
      if (await indexExists(client, 'idx_embeddings_hnsw_cosine')) {
        console.log('  ✓ idx_embeddings_hnsw_cosine already exists');
      } else if (await indexExists(client, 'idx_embeddings_vector')) {
        console.log('  ✓ idx_embeddings_vector already exists (original HNSW index)');
      } else {
        try {
          await client.query(`
            CREATE INDEX idx_embeddings_hnsw_cosine
            ON embeddings USING hnsw (embedding vector_cosine_ops)
          `);
          console.log('  + idx_embeddings_hnsw_cosine created');
        } catch (e: any) {
          console.log(`  ~ HNSW index creation skipped: ${e.message}`);
        }
      }
    } else {
      console.log('  ~ pgvector extension not installed (mock vector domain) — skipping HNSW index');
    }

    // ── 6. Create additional indexes ─────────────────────────────────────

    console.log('\n[6/6] Creating additional indexes...');

    const indexes = [
      { name: 'idx_knowledge_docs_status', sql: 'CREATE INDEX IF NOT EXISTS idx_knowledge_docs_status ON knowledge_documents(hotel_id, status)' },
      { name: 'idx_knowledge_docs_title', sql: 'CREATE INDEX IF NOT EXISTS idx_knowledge_docs_title ON knowledge_documents(hotel_id, title)' },
      { name: 'idx_embeddings_document', sql: 'CREATE INDEX IF NOT EXISTS idx_embeddings_document ON embeddings(document_id)' },
      { name: 'idx_search_log_hotel', sql: 'CREATE INDEX IF NOT EXISTS idx_search_log_hotel ON search_log(hotel_id, created_at)' },
      { name: 'idx_doc_versions_document', sql: 'CREATE INDEX IF NOT EXISTS idx_doc_versions_document ON knowledge_document_versions(document_id)' },
      { name: 'idx_doc_versions_hotel', sql: 'CREATE INDEX IF NOT EXISTS idx_doc_versions_hotel ON knowledge_document_versions(hotel_id)' },
    ];

    for (const idx of indexes) {
      try {
        await client.query(idx.sql);
        console.log(`  + ${idx.name}`);
      } catch (e: any) {
        console.log(`  ~ ${idx.name}: ${e.message}`);
      }
    }

    // ── Enable RLS on new tables ─────────────────────────────────────────

    console.log('\n[+] Enabling RLS on new tables...');

    try {
      await client.query(`ALTER TABLE knowledge_document_versions ENABLE ROW LEVEL SECURITY`);
      await client.query(`
        CREATE POLICY doc_versions_isolation_policy ON knowledge_document_versions
          FOR ALL
          USING (hotel_id = NULLIF(current_setting('app.current_hotel_id', true), '')::UUID)
      `);
      console.log('  + RLS enabled on knowledge_document_versions');
    } catch (e: any) {
      console.log(`  ~ knowledge_document_versions RLS: ${e.message}`);
    }

    try {
      await client.query(`ALTER TABLE search_log ENABLE ROW LEVEL SECURITY`);
      await client.query(`
        CREATE POLICY search_log_isolation_policy ON search_log
          FOR ALL
          USING (hotel_id = NULLIF(current_setting('app.current_hotel_id', true), '')::UUID)
      `);
      console.log('  + RLS enabled on search_log');
    } catch (e: any) {
      console.log(`  ~ search_log RLS: ${e.message}`);
    }

    await client.query('COMMIT');

    console.log('\n═══════════════════════════════════════════════════════════');
    console.log('  ✅ RAG Pipeline Migration Complete');
    console.log('═══════════════════════════════════════════════════════════\n');

  } catch (err: any) {
    await client.query('ROLLBACK');
    console.error('\n❌ Migration failed:', err.message);
    process.exit(1);
  } finally {
    client.release();
    await pool.end();
  }
}

migrate();
