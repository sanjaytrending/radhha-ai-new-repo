-- Phase 2: Enterprise Knowledge Platform (RAG + pgvector + AI Document Intelligence)

-- ── A. Fix CHECK constraint bug — 'correction' rows have always been rejected ──
ALTER TABLE knowledge_documents DROP CONSTRAINT IF EXISTS knowledge_documents_type_check;
ALTER TABLE knowledge_documents ADD CONSTRAINT knowledge_documents_type_check
  CHECK (type IN ('pdf', 'menu', 'policy', 'sop', 'correction'));

ALTER TABLE embeddings DROP CONSTRAINT IF EXISTS embeddings_source_type_check;
ALTER TABLE embeddings ADD CONSTRAINT embeddings_source_type_check
  CHECK (source_type IN ('pdf', 'menu', 'policy', 'sop', 'correction'));

-- ── B. knowledge_documents: failure tracking, versioning, storage integrity ──
ALTER TABLE knowledge_documents ADD COLUMN IF NOT EXISTS failure_reason TEXT;
ALTER TABLE knowledge_documents ADD COLUMN IF NOT EXISTS error_stack TEXT;
ALTER TABLE knowledge_documents ADD COLUMN IF NOT EXISTS retry_count INT NOT NULL DEFAULT 0;
ALTER TABLE knowledge_documents ADD COLUMN IF NOT EXISTS failed_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE knowledge_documents ADD COLUMN IF NOT EXISTS file_size_bytes BIGINT;
ALTER TABLE knowledge_documents ADD COLUMN IF NOT EXISTS processing_time_ms INT;
ALTER TABLE knowledge_documents ADD COLUMN IF NOT EXISTS checksum VARCHAR(64);
ALTER TABLE knowledge_documents ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP;

CREATE INDEX IF NOT EXISTS idx_knowledge_documents_checksum ON knowledge_documents(hotel_id, checksum);
CREATE INDEX IF NOT EXISTS idx_knowledge_documents_status ON knowledge_documents(hotel_id, status);

-- ── C. embeddings: chunk metadata for citations (page/heading/section/paragraph) ──
ALTER TABLE embeddings ADD COLUMN IF NOT EXISTS page_number INT;
ALTER TABLE embeddings ADD COLUMN IF NOT EXISTS heading TEXT;
ALTER TABLE embeddings ADD COLUMN IF NOT EXISTS section TEXT;
ALTER TABLE embeddings ADD COLUMN IF NOT EXISTS paragraph_index INT;
CREATE UNIQUE INDEX IF NOT EXISTS idx_embeddings_document_chunk ON embeddings(document_id, chunk_index);

-- ── D. knowledge_search_log — powers real search/usage analytics (Task 11) ──
CREATE TABLE IF NOT EXISTS knowledge_search_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  hotel_id UUID NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
  query_text TEXT NOT NULL,
  source VARCHAR(30) NOT NULL,
  document_id UUID REFERENCES knowledge_documents(id) ON DELETE SET NULL,
  top_similarity NUMERIC(5,4),
  results_returned INT NOT NULL DEFAULT 0,
  threshold_used NUMERIC(5,4) NOT NULL,
  retrieval_time_ms INT,
  conversation_id UUID REFERENCES conversations(id) ON DELETE SET NULL,
  user_id UUID,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_knowledge_search_log_hotel_created ON knowledge_search_log(hotel_id, created_at);
CREATE INDEX IF NOT EXISTS idx_knowledge_search_log_document ON knowledge_search_log(document_id);

ALTER TABLE knowledge_search_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE knowledge_search_log FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation_policy ON knowledge_search_log
  USING (hotel_id = (SELECT current_setting('app.current_hotel_id', true)::uuid));
GRANT SELECT, INSERT, UPDATE, DELETE ON knowledge_search_log TO radha_app;

-- ── E. knowledge_document_reviews — AI Document Review (Task 13) ──
CREATE TABLE IF NOT EXISTS knowledge_document_reviews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  hotel_id UUID NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
  document_id UUID NOT NULL REFERENCES knowledge_documents(id) ON DELETE CASCADE,
  document_version INT NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'pending',
  executive_summary TEXT,
  security_findings JSONB DEFAULT '[]',
  missing_information JSONB DEFAULT '[]',
  contradictions JSONB DEFAULT '[]',
  compliance_risks JSONB DEFAULT '[]',
  operational_risks JSONB DEFAULT '[]',
  policy_suggestions JSONB DEFAULT '[]',
  guest_experience_improvements JSONB DEFAULT '[]',
  revenue_opportunities JSONB DEFAULT '[]',
  action_items JSONB DEFAULT '[]',
  raw_llm_response JSONB,
  model_provider VARCHAR(30),
  model_name VARCHAR(60),
  tokens_used INT,
  cost NUMERIC(10,6),
  failure_reason TEXT,
  requested_by UUID,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
  completed_at TIMESTAMP WITH TIME ZONE
);
CREATE INDEX IF NOT EXISTS idx_knowledge_document_reviews_doc ON knowledge_document_reviews(document_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_knowledge_document_reviews_hotel ON knowledge_document_reviews(hotel_id, created_at DESC);

ALTER TABLE knowledge_document_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE knowledge_document_reviews FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation_policy ON knowledge_document_reviews
  USING (hotel_id = (SELECT current_setting('app.current_hotel_id', true)::uuid));
GRANT SELECT, INSERT, UPDATE, DELETE ON knowledge_document_reviews TO radha_app;

GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO radha_app;
