-- ============================================================================
-- Migration 067: Redundant Conversation Queue (Redis fallback durability)
-- ============================================================================
-- The conversation queue provides a durable Postgres fallback when Redis is
-- unavailable, so inbound/outbound conversation events are never lost. The
-- application's enqueueConversationEvent() writes to Redis first and falls back
-- to this table; drainPostgresQueue() drains it when Redis recovers.

CREATE TABLE IF NOT EXISTS conversation_queue (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  hotel_id UUID NOT NULL,
  conversation_id UUID NOT NULL,
  event_type VARCHAR(50) NOT NULL,
  payload JSONB NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  processed_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_conv_queue_pending
  ON conversation_queue (created_at) WHERE processed_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_conv_queue_hotel
  ON conversation_queue (hotel_id, conversation_id);

-- RLS: tenant isolation. Conversation queues are tenant-scoped.
ALTER TABLE conversation_queue ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'conversation_queue' AND policyname = 'tenant_isolation_conversation_queue'
  ) THEN
    CREATE POLICY tenant_isolation_conversation_queue ON conversation_queue FOR ALL
      USING (hotel_id = current_setting('app.current_hotel_id')::uuid)
      WITH CHECK (hotel_id = current_setting('app.current_hotel_id')::uuid);
  END IF;
END $$;

GRANT ALL PRIVILEGES ON TABLE conversation_queue TO radha_app;
