-- Migration: 045_enrich_conversations
-- Adds metadata columns to conversations table for the Phase 24 AI Console sidebar
-- Supports: favorites, pins, archive, title, tags, conversation context memory

ALTER TABLE conversations ADD COLUMN IF NOT EXISTS title TEXT;
ALTER TABLE conversations ADD COLUMN IF NOT EXISTS is_favorite BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE conversations ADD COLUMN IF NOT EXISTS is_archived BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE conversations ADD COLUMN IF NOT EXISTS is_pinned BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE conversations ADD COLUMN IF NOT EXISTS tags TEXT[] NOT NULL DEFAULT '{}';
ALTER TABLE conversations ADD COLUMN IF NOT EXISTS conversation_context JSONB NOT NULL DEFAULT '{}';

-- Index for filtered sidebar queries
CREATE INDEX IF NOT EXISTS idx_conversations_hotel_pinned 
ON conversations (hotel_id, is_pinned DESC, updated_at DESC) 
WHERE is_pinned = TRUE AND is_archived = FALSE;

CREATE INDEX IF NOT EXISTS idx_conversations_hotel_favorite 
ON conversations (hotel_id, is_favorite DESC, updated_at DESC) 
WHERE is_favorite = TRUE AND is_archived = FALSE;

CREATE INDEX IF NOT EXISTS idx_conversations_hotel_active 
ON conversations (hotel_id, updated_at DESC) 
WHERE is_archived = FALSE;

-- Full-text search support for conversation titles and tags
CREATE INDEX IF NOT EXISTS idx_conversations_title_gin 
ON conversations USING gin (to_tsvector('english', COALESCE(title, '')));
