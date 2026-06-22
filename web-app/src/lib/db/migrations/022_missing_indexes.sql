-- Migration 022: Add missing indexes for conversations, messages, bookings, and guests
-- Radha AI Phase 16.2A - Database Performance Improvements

-- Index conversations by updated_at descending for dashboard listings
CREATE INDEX IF NOT EXISTS idx_conversations_updated_at ON conversations (updated_at DESC);

-- Index messages by timestamp descending for chat history lookups
CREATE INDEX IF NOT EXISTS idx_messages_timestamp ON messages (timestamp DESC);

-- Index bookings by status for analytics and lookup queries
CREATE INDEX IF NOT EXISTS idx_bookings_status ON bookings (status);

-- Index guests by phone number for quick profile retrieval during webchat / whatsapp hooks
CREATE INDEX IF NOT EXISTS idx_guests_phone ON guests (phone);
