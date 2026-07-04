-- Idempotent, re-runnable verification/enforcement for the Phase 2 RAG platform.
-- Safe to run repeatedly in any environment (dev, CI, production) to confirm
-- the database is on real pgvector, never the JS-side mock domain.

CREATE EXTENSION IF NOT EXISTS vector;

DO $$
BEGIN
  IF (SELECT udt_name FROM information_schema.columns
      WHERE table_name = 'embeddings' AND column_name = 'embedding') <> 'vector' THEN
    RAISE EXCEPTION 'embeddings.embedding is not a real pgvector column — refusing to proceed. This environment may have been provisioned with the mock vector domain (see scripts/init-db-schema.ts ENABLE_VECTOR_MOCK gate).';
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_embeddings_vector
  ON embeddings USING hnsw (embedding vector_cosine_ops);
