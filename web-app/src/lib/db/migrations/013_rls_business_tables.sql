-- Phase 13A RLS Expansion for Business Tables

-- Enable RLS on other business tables
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE bookings ENABLE ROW LEVEL SECURITY;
ALTER TABLE guests ENABLE ROW LEVEL SECURITY;
ALTER TABLE conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE rooms ENABLE ROW LEVEL SECURITY;
ALTER TABLE room_types ENABLE ROW LEVEL SECURITY;
ALTER TABLE room_blocks ENABLE ROW LEVEL SECURITY;
ALTER TABLE payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE knowledge_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE embeddings ENABLE ROW LEVEL SECURITY;
ALTER TABLE staff ENABLE ROW LEVEL SECURITY;
ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE analytics ENABLE ROW LEVEL SECURITY;
ALTER TABLE handover_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE ai_token_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE whatsapp_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE whatsapp_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE whatsapp_message_costs ENABLE ROW LEVEL SECURITY;
ALTER TABLE booking_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE analytics_events ENABLE ROW LEVEL SECURITY;

-- Create Isolation Policies for all of them using the tenant settings context

-- users isolation policy
DROP POLICY IF EXISTS users_isolation ON users;
CREATE POLICY users_isolation ON users
    FOR ALL
    USING (hotel_id = NULLIF(current_setting('app.current_hotel_id', true), '')::UUID);

-- bookings isolation policy
DROP POLICY IF EXISTS bookings_isolation ON bookings;
CREATE POLICY bookings_isolation ON bookings
    FOR ALL
    USING (hotel_id = NULLIF(current_setting('app.current_hotel_id', true), '')::UUID);

-- guests isolation policy
DROP POLICY IF EXISTS guests_isolation ON guests;
CREATE POLICY guests_isolation ON guests
    FOR ALL
    USING (hotel_id = NULLIF(current_setting('app.current_hotel_id', true), '')::UUID);

-- conversations isolation policy
DROP POLICY IF EXISTS conversations_isolation ON conversations;
CREATE POLICY conversations_isolation ON conversations
    FOR ALL
    USING (hotel_id = NULLIF(current_setting('app.current_hotel_id', true), '')::UUID);

-- messages isolation policy (messages table does not have hotel_id, references conversations)
DROP POLICY IF EXISTS messages_isolation ON messages;
CREATE POLICY messages_isolation ON messages
    FOR ALL
    USING (EXISTS (
        SELECT 1 FROM conversations c 
        WHERE c.id = messages.conversation_id 
          AND c.hotel_id = NULLIF(current_setting('app.current_hotel_id', true), '')::UUID
    ));

-- rooms isolation policy
DROP POLICY IF EXISTS rooms_isolation ON rooms;
CREATE POLICY rooms_isolation ON rooms
    FOR ALL
    USING (hotel_id = NULLIF(current_setting('app.current_hotel_id', true), '')::UUID);

-- room_types isolation policy
DROP POLICY IF EXISTS room_types_isolation ON room_types;
CREATE POLICY room_types_isolation ON room_types
    FOR ALL
    USING (hotel_id = NULLIF(current_setting('app.current_hotel_id', true), '')::UUID);

-- room_blocks isolation policy
DROP POLICY IF EXISTS room_blocks_isolation ON room_blocks;
CREATE POLICY room_blocks_isolation ON room_blocks
    FOR ALL
    USING (hotel_id = NULLIF(current_setting('app.current_hotel_id', true), '')::UUID);

-- payments isolation policy
DROP POLICY IF EXISTS payments_isolation ON payments;
CREATE POLICY payments_isolation ON payments
    FOR ALL
    USING (hotel_id = NULLIF(current_setting('app.current_hotel_id', true), '')::UUID);

-- knowledge_documents isolation policy
DROP POLICY IF EXISTS knowledge_documents_isolation ON knowledge_documents;
CREATE POLICY knowledge_documents_isolation ON knowledge_documents
    FOR ALL
    USING (hotel_id = NULLIF(current_setting('app.current_hotel_id', true), '')::UUID);

-- embeddings isolation policy
DROP POLICY IF EXISTS embeddings_isolation ON embeddings;
CREATE POLICY embeddings_isolation ON embeddings
    FOR ALL
    USING (hotel_id = NULLIF(current_setting('app.current_hotel_id', true), '')::UUID);

-- staff isolation policy
DROP POLICY IF EXISTS staff_isolation ON staff;
CREATE POLICY staff_isolation ON staff
    FOR ALL
    USING (hotel_id = NULLIF(current_setting('app.current_hotel_id', true), '')::UUID);

-- notifications isolation policy
DROP POLICY IF EXISTS notifications_isolation ON notifications;
CREATE POLICY notifications_isolation ON notifications
    FOR ALL
    USING (hotel_id = NULLIF(current_setting('app.current_hotel_id', true), '')::UUID);

-- analytics isolation policy
DROP POLICY IF EXISTS analytics_isolation ON analytics;
CREATE POLICY analytics_isolation ON analytics
    FOR ALL
    USING (hotel_id = NULLIF(current_setting('app.current_hotel_id', true), '')::UUID);

-- handover_logs isolation policy (references conversations)
DROP POLICY IF EXISTS handover_logs_isolation ON handover_logs;
CREATE POLICY handover_logs_isolation ON handover_logs
    FOR ALL
    USING (EXISTS (
        SELECT 1 FROM conversations c 
        WHERE c.id = handover_logs.conversation_id 
          AND c.hotel_id = NULLIF(current_setting('app.current_hotel_id', true), '')::UUID
    ));

-- ai_token_logs isolation policy
DROP POLICY IF EXISTS ai_token_logs_isolation ON ai_token_logs;
CREATE POLICY ai_token_logs_isolation ON ai_token_logs
    FOR ALL
    USING (hotel_id = NULLIF(current_setting('app.current_hotel_id', true), '')::UUID);

-- whatsapp_templates isolation policy
DROP POLICY IF EXISTS whatsapp_templates_isolation ON whatsapp_templates;
CREATE POLICY whatsapp_templates_isolation ON whatsapp_templates
    FOR ALL
    USING (hotel_id = NULLIF(current_setting('app.current_hotel_id', true), '')::UUID);

-- whatsapp_accounts isolation policy
DROP POLICY IF EXISTS whatsapp_accounts_isolation ON whatsapp_accounts;
CREATE POLICY whatsapp_accounts_isolation ON whatsapp_accounts
    FOR ALL
    USING (hotel_id = NULLIF(current_setting('app.current_hotel_id', true), '')::UUID);

-- whatsapp_message_costs isolation policy
DROP POLICY IF EXISTS whatsapp_message_costs_isolation ON whatsapp_message_costs;
CREATE POLICY whatsapp_message_costs_isolation ON whatsapp_message_costs
    FOR ALL
    USING (hotel_id = NULLIF(current_setting('app.current_hotel_id', true), '')::UUID);

-- booking_history isolation policy
DROP POLICY IF EXISTS booking_history_isolation ON booking_history;
CREATE POLICY booking_history_isolation ON booking_history
    FOR ALL
    USING (hotel_id = NULLIF(current_setting('app.current_hotel_id', true), '')::UUID);

-- analytics_events isolation policy
DROP POLICY IF EXISTS analytics_events_isolation ON analytics_events;
CREATE POLICY analytics_events_isolation ON analytics_events
    FOR ALL
    USING (hotel_id = NULLIF(current_setting('app.current_hotel_id', true), '')::UUID);

-- Security Definer Function for credentials lookup bypass
CREATE OR REPLACE FUNCTION lookup_user_by_email(email_input TEXT)
RETURNS TABLE (
  id UUID,
  email VARCHAR,
  password_hash VARCHAR,
  role VARCHAR,
  hotel_id UUID,
  created_at TIMESTAMP WITH TIME ZONE,
  failed_login_attempts INTEGER,
  locked_until TIMESTAMP WITH TIME ZONE,
  email_verified BOOLEAN,
  last_login_at TIMESTAMP WITH TIME ZONE,
  mfa_secret_encrypted TEXT,
  mfa_enabled BOOLEAN,
  mfa_backup_codes JSONB
) SECURITY DEFINER AS $$
BEGIN
  RETURN QUERY
  SELECT 
    u.id, 
    u.email, 
    u.password_hash, 
    u.role, 
    u.hotel_id, 
    u.created_at,
    u.failed_login_attempts, 
    u.locked_until, 
    u.email_verified,
    u.last_login_at,
    u.mfa_secret_encrypted, 
    u.mfa_enabled, 
    u.mfa_backup_codes
  FROM users u
  WHERE LOWER(u.email) = LOWER(email_input);
END;
$$ LANGUAGE plpgsql;
