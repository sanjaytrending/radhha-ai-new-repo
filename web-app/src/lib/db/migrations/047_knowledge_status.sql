-- Add status column to tracking states in knowledge_documents
ALTER TABLE knowledge_documents ADD COLUMN IF NOT EXISTS status VARCHAR(20) NOT NULL DEFAULT 'ready';

-- Grant permissions
GRANT UPDATE(status) ON knowledge_documents TO radha_app;
