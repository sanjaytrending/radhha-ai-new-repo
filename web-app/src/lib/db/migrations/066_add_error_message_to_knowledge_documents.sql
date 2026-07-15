-- ============================================================
-- Migration 066: Add error_message column to knowledge_documents
-- ============================================================

ALTER TABLE knowledge_documents 
    ADD COLUMN IF NOT EXISTS error_message TEXT,
    ADD COLUMN IF NOT EXISTS chunk_count INTEGER DEFAULT 0,
    ADD COLUMN IF NOT EXISTS embedding_count INTEGER DEFAULT 0,
    ADD COLUMN IF NOT EXISTS last_retry_at TIMESTAMP WITH TIME ZONE,
    ADD COLUMN IF NOT EXISTS processing_completed_at TIMESTAMP WITH TIME ZONE,
    ADD COLUMN IF NOT EXISTS metadata JSONB DEFAULT '{}'::jsonb;

GRANT UPDATE(error_message, chunk_count, embedding_count, last_retry_at, processing_completed_at, metadata) ON knowledge_documents TO radha_app;
