-- 1. Create ai_corrections table
CREATE TABLE IF NOT EXISTS ai_corrections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  hotel_id UUID NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
  conversation_id UUID REFERENCES conversations(id) ON DELETE SET NULL,
  message_id UUID REFERENCES messages(id) ON DELETE SET NULL,
  guest_query TEXT NOT NULL,
  incorrect_response TEXT NOT NULL,
  corrected_response TEXT NOT NULL,
  reason TEXT,
  category VARCHAR(50),
  status VARCHAR(20) NOT NULL DEFAULT 'pending', -- pending, approved, rejected
  document_id UUID REFERENCES knowledge_documents(id) ON DELETE SET NULL,
  created_by UUID,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- 2. Create indexes for performance lookup
CREATE INDEX IF NOT EXISTS idx_ai_corrections_hotel ON ai_corrections(hotel_id);
CREATE INDEX IF NOT EXISTS idx_ai_corrections_status ON ai_corrections(status);
CREATE INDEX IF NOT EXISTS idx_ai_corrections_created_at ON ai_corrections(created_at);

-- 3. Enable Row Level Security (RLS)
ALTER TABLE ai_corrections ENABLE ROW LEVEL SECURITY;

-- 4. Create RLS policies for tenant isolation
CREATE POLICY tenant_isolation_policy ON ai_corrections
  USING (hotel_id = (SELECT current_setting('app.current_hotel_id', true)::uuid));

-- 5. Grant CRUD permissions to radha_app role
GRANT SELECT, INSERT, UPDATE, DELETE ON ai_corrections TO radha_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO radha_app;
