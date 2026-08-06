-- ══════════════════════════════════════════════════════════════════════════════
-- Migration 071: RLS Performance Optimization (InitPlan fix)
--
-- Wraps current_setting() calls in (SELECT ...) so PostgreSQL evaluates them
-- once per query instead of once per row. Critical for large tables.
--
-- Before: USING (hotel_id = NULLIF(current_setting(...), '')::UUID)
-- After:  USING (hotel_id = (SELECT NULLIF(current_setting(...), '')::UUID))
--
-- Safe to run multiple times (all DROP POLICY IF EXISTS).
-- ══════════════════════════════════════════════════════════════════════════════

BEGIN;

-- ┌─────────────────────────────────────────────────────────────────────────────┐
-- │  Helper: The optimized expression used in all policies below               │
-- │  (SELECT NULLIF(current_setting('app.current_hotel_id', true), '')::UUID)  │
-- └─────────────────────────────────────────────────────────────────────────────┘


-- ═══════════════════════════════════════════════════════════════════════════════
-- CORE BUSINESS TABLES (from migration 013)
-- Some tables have duplicate policies from different migrations — clean up both
-- ═══════════════════════════════════════════════════════════════════════════════

-- ── users ────────────────────────────────────────────────────────────────────
DROP POLICY IF EXISTS hotel_isolation_policy ON users;
DROP POLICY IF EXISTS users_isolation ON users;
CREATE POLICY users_isolation ON users
    FOR ALL
    USING (hotel_id = (SELECT NULLIF(current_setting('app.current_hotel_id', true), '')::UUID));

-- ── bookings ─────────────────────────────────────────────────────────────────
DROP POLICY IF EXISTS booking_isolation_policy ON bookings;
DROP POLICY IF EXISTS bookings_isolation ON bookings;
CREATE POLICY bookings_isolation ON bookings
    FOR ALL
    USING (hotel_id = (SELECT NULLIF(current_setting('app.current_hotel_id', true), '')::UUID));

-- ── guests ───────────────────────────────────────────────────────────────────
DROP POLICY IF EXISTS guests_isolation ON guests;
CREATE POLICY guests_isolation ON guests
    FOR ALL
    USING (hotel_id = (SELECT NULLIF(current_setting('app.current_hotel_id', true), '')::UUID));

-- ── conversations ────────────────────────────────────────────────────────────
DROP POLICY IF EXISTS conversation_isolation_policy ON conversations;
DROP POLICY IF EXISTS conversations_isolation ON conversations;
CREATE POLICY conversations_isolation ON conversations
    FOR ALL
    USING (hotel_id = (SELECT NULLIF(current_setting('app.current_hotel_id', true), '')::UUID));

-- ── messages (EXISTS subquery — wrap the inner current_setting) ──────────────
DROP POLICY IF EXISTS messages_isolation ON messages;
CREATE POLICY messages_isolation ON messages
    FOR ALL
    USING (EXISTS (
        SELECT 1 FROM conversations c 
        WHERE c.id = messages.conversation_id 
          AND c.hotel_id = (SELECT NULLIF(current_setting('app.current_hotel_id', true), '')::UUID)
    ));

-- ── rooms ────────────────────────────────────────────────────────────────────
DROP POLICY IF EXISTS rooms_isolation ON rooms;
CREATE POLICY rooms_isolation ON rooms
    FOR ALL
    USING (hotel_id = (SELECT NULLIF(current_setting('app.current_hotel_id', true), '')::UUID));

-- ── room_types ───────────────────────────────────────────────────────────────
DROP POLICY IF EXISTS room_types_isolation ON room_types;
CREATE POLICY room_types_isolation ON room_types
    FOR ALL
    USING (hotel_id = (SELECT NULLIF(current_setting('app.current_hotel_id', true), '')::UUID));

-- ── room_blocks ──────────────────────────────────────────────────────────────
DROP POLICY IF EXISTS room_blocks_isolation_policy ON room_blocks;
DROP POLICY IF EXISTS room_blocks_isolation ON room_blocks;
CREATE POLICY room_blocks_isolation ON room_blocks
    FOR ALL
    USING (hotel_id = (SELECT NULLIF(current_setting('app.current_hotel_id', true), '')::UUID));

-- ── payments ─────────────────────────────────────────────────────────────────
DROP POLICY IF EXISTS payments_isolation ON payments;
CREATE POLICY payments_isolation ON payments
    FOR ALL
    USING (hotel_id = (SELECT NULLIF(current_setting('app.current_hotel_id', true), '')::UUID));

-- ── knowledge_documents ──────────────────────────────────────────────────────
DROP POLICY IF EXISTS knowledge_documents_isolation ON knowledge_documents;
CREATE POLICY knowledge_documents_isolation ON knowledge_documents
    FOR ALL
    USING (hotel_id = (SELECT NULLIF(current_setting('app.current_hotel_id', true), '')::UUID));

-- ── embeddings ───────────────────────────────────────────────────────────────
DROP POLICY IF EXISTS embeddings_isolation_policy ON embeddings;
DROP POLICY IF EXISTS embeddings_isolation ON embeddings;
CREATE POLICY embeddings_isolation ON embeddings
    FOR ALL
    USING (hotel_id = (SELECT NULLIF(current_setting('app.current_hotel_id', true), '')::UUID));

-- ── staff ────────────────────────────────────────────────────────────────────
DROP POLICY IF EXISTS staff_isolation ON staff;
CREATE POLICY staff_isolation ON staff
    FOR ALL
    USING (hotel_id = (SELECT NULLIF(current_setting('app.current_hotel_id', true), '')::UUID));

-- ── notifications ────────────────────────────────────────────────────────────
DROP POLICY IF EXISTS notifications_isolation ON notifications;
CREATE POLICY notifications_isolation ON notifications
    FOR ALL
    USING (hotel_id = (SELECT NULLIF(current_setting('app.current_hotel_id', true), '')::UUID));

-- ── analytics ────────────────────────────────────────────────────────────────
DROP POLICY IF EXISTS analytics_isolation ON analytics;
CREATE POLICY analytics_isolation ON analytics
    FOR ALL
    USING (hotel_id = (SELECT NULLIF(current_setting('app.current_hotel_id', true), '')::UUID));

-- ── handover_logs (EXISTS subquery) ──────────────────────────────────────────
DROP POLICY IF EXISTS handover_logs_isolation ON handover_logs;
CREATE POLICY handover_logs_isolation ON handover_logs
    FOR ALL
    USING (EXISTS (
        SELECT 1 FROM conversations c 
        WHERE c.id = handover_logs.conversation_id 
          AND c.hotel_id = (SELECT NULLIF(current_setting('app.current_hotel_id', true), '')::UUID)
    ));

-- ── ai_token_logs ────────────────────────────────────────────────────────────
DROP POLICY IF EXISTS ai_token_logs_isolation ON ai_token_logs;
CREATE POLICY ai_token_logs_isolation ON ai_token_logs
    FOR ALL
    USING (hotel_id = (SELECT NULLIF(current_setting('app.current_hotel_id', true), '')::UUID));

-- ── whatsapp_templates ───────────────────────────────────────────────────────
DROP POLICY IF EXISTS whatsapp_templates_isolation_policy ON whatsapp_templates;
DROP POLICY IF EXISTS whatsapp_templates_isolation ON whatsapp_templates;
CREATE POLICY whatsapp_templates_isolation ON whatsapp_templates
    FOR ALL
    USING (hotel_id = (SELECT NULLIF(current_setting('app.current_hotel_id', true), '')::UUID));

-- ── whatsapp_accounts ────────────────────────────────────────────────────────
DROP POLICY IF EXISTS whatsapp_accounts_isolation_policy ON whatsapp_accounts;
DROP POLICY IF EXISTS whatsapp_accounts_isolation ON whatsapp_accounts;
CREATE POLICY whatsapp_accounts_isolation ON whatsapp_accounts
    FOR ALL
    USING (hotel_id = (SELECT NULLIF(current_setting('app.current_hotel_id', true), '')::UUID));

-- ── whatsapp_message_costs ───────────────────────────────────────────────────
DROP POLICY IF EXISTS whatsapp_message_costs_isolation_policy ON whatsapp_message_costs;
DROP POLICY IF EXISTS whatsapp_message_costs_isolation ON whatsapp_message_costs;
CREATE POLICY whatsapp_message_costs_isolation ON whatsapp_message_costs
    FOR ALL
    USING (hotel_id = (SELECT NULLIF(current_setting('app.current_hotel_id', true), '')::UUID));

-- ── booking_history ──────────────────────────────────────────────────────────
DROP POLICY IF EXISTS booking_history_isolation_policy ON booking_history;
DROP POLICY IF EXISTS booking_history_isolation ON booking_history;
CREATE POLICY booking_history_isolation ON booking_history
    FOR ALL
    USING (hotel_id = (SELECT NULLIF(current_setting('app.current_hotel_id', true), '')::UUID));

-- ── analytics_events ─────────────────────────────────────────────────────────
DROP POLICY IF EXISTS analytics_events_isolation_policy ON analytics_events;
DROP POLICY IF EXISTS analytics_events_isolation ON analytics_events;
CREATE POLICY analytics_events_isolation ON analytics_events
    FOR ALL
    USING (hotel_id = (SELECT NULLIF(current_setting('app.current_hotel_id', true), '')::UUID));


-- ═══════════════════════════════════════════════════════════════════════════════
-- SESSION / AUTH / SECURITY TABLES
-- ═══════════════════════════════════════════════════════════════════════════════

-- ── user_sessions ────────────────────────────────────────────────────────────
DROP POLICY IF EXISTS user_sessions_isolation ON user_sessions;
CREATE POLICY user_sessions_isolation ON user_sessions
    FOR ALL
    USING (hotel_id = (SELECT NULLIF(current_setting('app.current_hotel_id', true), '')::UUID));

-- ── audit_logs ───────────────────────────────────────────────────────────────
DROP POLICY IF EXISTS audit_logs_isolation ON audit_logs;
CREATE POLICY audit_logs_isolation ON audit_logs
    FOR ALL
    USING (hotel_id = (SELECT NULLIF(current_setting('app.current_hotel_id', true), '')::UUID));

-- ── rate_limits ──────────────────────────────────────────────────────────────
DROP POLICY IF EXISTS rate_limits_isolation ON rate_limits;
CREATE POLICY rate_limits_isolation ON rate_limits
    FOR ALL
    USING (hotel_id = (SELECT NULLIF(current_setting('app.current_hotel_id', true), '')::UUID));

-- ── security_events (3 separate policies with NULL handling) ─────────────────
DROP POLICY IF EXISTS security_events_select_update ON security_events;
DROP POLICY IF EXISTS security_events_insert ON security_events;
DROP POLICY IF EXISTS security_events_update ON security_events;

CREATE POLICY security_events_select_update ON security_events
    FOR SELECT
    USING (hotel_id IS NULL OR hotel_id = (SELECT NULLIF(current_setting('app.current_hotel_id', true), '')::UUID));

CREATE POLICY security_events_insert ON security_events
    FOR INSERT
    WITH CHECK (
        hotel_id IS NULL 
        OR hotel_id = (SELECT NULLIF(current_setting('app.current_hotel_id', true), '')::UUID)
    );

CREATE POLICY security_events_update ON security_events
    FOR UPDATE
    USING (hotel_id IS NULL OR hotel_id = (SELECT NULLIF(current_setting('app.current_hotel_id', true), '')::UUID));

-- ── background_jobs ──────────────────────────────────────────────────────────
DROP POLICY IF EXISTS background_jobs_isolation ON background_jobs;
CREATE POLICY background_jobs_isolation ON background_jobs
    FOR ALL
    USING (hotel_id = (SELECT NULLIF(current_setting('app.current_hotel_id', true), '')::UUID));

-- ── impersonation_sessions ───────────────────────────────────────────────────
DROP POLICY IF EXISTS impersonations_isolation ON impersonation_sessions;
CREATE POLICY impersonations_isolation ON impersonation_sessions
    FOR ALL
    USING (hotel_id = (SELECT NULLIF(current_setting('app.current_hotel_id', true), '')::UUID));


-- ═══════════════════════════════════════════════════════════════════════════════
-- ROOM / PROPERTY TABLES
-- ═══════════════════════════════════════════════════════════════════════════════

-- ── room_images ──────────────────────────────────────────────────────────────
DROP POLICY IF EXISTS room_images_isolation ON room_images;
CREATE POLICY room_images_isolation ON room_images
    FOR ALL
    USING (hotel_id = (SELECT NULLIF(current_setting('app.current_hotel_id', true), '')::UUID));

-- ── room_allocations ─────────────────────────────────────────────────────────
DROP POLICY IF EXISTS room_allocations_isolation ON room_allocations;
CREATE POLICY room_allocations_isolation ON room_allocations
    FOR ALL
    USING (hotel_id = (SELECT NULLIF(current_setting('app.current_hotel_id', true), '')::UUID));

-- ── dashboard_config ─────────────────────────────────────────────────────────
DROP POLICY IF EXISTS dashboard_config_isolation ON dashboard_config;
CREATE POLICY dashboard_config_isolation ON dashboard_config
    FOR ALL
    USING (hotel_id = (SELECT NULLIF(current_setting('app.current_hotel_id', true), '')::UUID));


-- ═══════════════════════════════════════════════════════════════════════════════
-- BILLING / SUBSCRIPTION TABLES
-- ═══════════════════════════════════════════════════════════════════════════════

-- ── subscriptions ────────────────────────────────────────────────────────────
DROP POLICY IF EXISTS subscriptions_isolation ON subscriptions;
CREATE POLICY subscriptions_isolation ON subscriptions
    FOR ALL
    USING (hotel_id = (SELECT NULLIF(current_setting('app.current_hotel_id', true), '')::UUID));

-- ── invoices ─────────────────────────────────────────────────────────────────
DROP POLICY IF EXISTS invoices_isolation ON invoices;
CREATE POLICY invoices_isolation ON invoices
    FOR ALL
    USING (hotel_id = (SELECT NULLIF(current_setting('app.current_hotel_id', true), '')::UUID));

-- ── billing_transactions ─────────────────────────────────────────────────────
DROP POLICY IF EXISTS billing_transactions_isolation ON billing_transactions;
CREATE POLICY billing_transactions_isolation ON billing_transactions
    FOR ALL
    USING (hotel_id = (SELECT NULLIF(current_setting('app.current_hotel_id', true), '')::UUID));


-- ═══════════════════════════════════════════════════════════════════════════════
-- CHANNEL MANAGER TABLES
-- ═══════════════════════════════════════════════════════════════════════════════

-- ── channel_connections ──────────────────────────────────────────────────────
DROP POLICY IF EXISTS channel_connections_isolation ON channel_connections;
CREATE POLICY channel_connections_isolation ON channel_connections
    FOR ALL
    USING (hotel_id = (SELECT NULLIF(current_setting('app.current_hotel_id', true), '')::UUID));

-- ── channel_bookings ─────────────────────────────────────────────────────────
DROP POLICY IF EXISTS channel_bookings_isolation ON channel_bookings;
CREATE POLICY channel_bookings_isolation ON channel_bookings
    FOR ALL
    USING (hotel_id = (SELECT NULLIF(current_setting('app.current_hotel_id', true), '')::UUID));

-- ── channel_rate_plans ───────────────────────────────────────────────────────
DROP POLICY IF EXISTS channel_rate_plans_isolation ON channel_rate_plans;
CREATE POLICY channel_rate_plans_isolation ON channel_rate_plans
    FOR ALL
    USING (hotel_id = (SELECT NULLIF(current_setting('app.current_hotel_id', true), '')::UUID));

-- ── channel_sync_jobs ────────────────────────────────────────────────────────
DROP POLICY IF EXISTS channel_sync_jobs_isolation ON channel_sync_jobs;
CREATE POLICY channel_sync_jobs_isolation ON channel_sync_jobs
    FOR ALL
    USING (hotel_id = (SELECT NULLIF(current_setting('app.current_hotel_id', true), '')::UUID));

-- ── channel_logs ─────────────────────────────────────────────────────────────
DROP POLICY IF EXISTS channel_logs_isolation ON channel_logs;
CREATE POLICY channel_logs_isolation ON channel_logs
    FOR ALL
    USING (hotel_id = (SELECT NULLIF(current_setting('app.current_hotel_id', true), '')::UUID));


-- ═══════════════════════════════════════════════════════════════════════════════
-- KNOWLEDGE / RAG TABLES
-- ═══════════════════════════════════════════════════════════════════════════════

-- ── knowledge_search_log ─────────────────────────────────────────────────────
DROP POLICY IF EXISTS tenant_isolation_policy ON knowledge_search_log;
CREATE POLICY tenant_isolation_policy ON knowledge_search_log
    FOR ALL
    USING (hotel_id = (SELECT NULLIF(current_setting('app.current_hotel_id', true), '')::UUID));

-- ── knowledge_document_reviews ───────────────────────────────────────────────
DROP POLICY IF EXISTS tenant_isolation_policy ON knowledge_document_reviews;
CREATE POLICY tenant_isolation_policy ON knowledge_document_reviews
    FOR ALL
    USING (hotel_id = (SELECT NULLIF(current_setting('app.current_hotel_id', true), '')::UUID));

-- ── ai_corrections ───────────────────────────────────────────────────────────
DROP POLICY IF EXISTS tenant_isolation_policy ON ai_corrections;
CREATE POLICY tenant_isolation_policy ON ai_corrections
    FOR ALL
    USING (hotel_id = (SELECT NULLIF(current_setting('app.current_hotel_id', true), '')::UUID));


-- ═══════════════════════════════════════════════════════════════════════════════
-- WHATSAPP / WEBHOOK TABLES
-- ═══════════════════════════════════════════════════════════════════════════════

-- ── whatsapp_webhook_replay ──────────────────────────────────────────────────
DROP POLICY IF EXISTS webhook_replay_isolation_policy ON whatsapp_webhook_replay;
DROP POLICY IF EXISTS webhook_replay_isolation ON whatsapp_webhook_replay;
CREATE POLICY webhook_replay_isolation ON whatsapp_webhook_replay
    FOR ALL
    USING (hotel_id = (SELECT NULLIF(current_setting('app.current_hotel_id', true), '')::UUID));


-- ═══════════════════════════════════════════════════════════════════════════════
-- OTHER TABLES
-- ═══════════════════════════════════════════════════════════════════════════════

-- ── daily_pms_metrics ────────────────────────────────────────────────────────
DROP POLICY IF EXISTS tenant_isolation_policy ON daily_pms_metrics;
CREATE POLICY tenant_isolation_policy ON daily_pms_metrics
    FOR ALL
    USING (hotel_id = (SELECT NULLIF(current_setting('app.current_hotel_id', true), '')::UUID));

-- ── guest_feedback ───────────────────────────────────────────────────────────
DROP POLICY IF EXISTS guest_feedback_isolation_policy ON guest_feedback;
CREATE POLICY guest_feedback_isolation_policy ON guest_feedback
    FOR ALL
    USING (hotel_id = (SELECT NULLIF(current_setting('app.current_hotel_id', true), '')::UUID));

-- ── search_log ───────────────────────────────────────────────────────────────
DROP POLICY IF EXISTS search_log_isolation_policy ON search_log;
CREATE POLICY search_log_isolation_policy ON search_log
    FOR ALL
    USING (hotel_id = (SELECT NULLIF(current_setting('app.current_hotel_id', true), '')::UUID))
    WITH CHECK (hotel_id = (SELECT NULLIF(current_setting('app.current_hotel_id', true), '')::UUID));

-- ── knowledge_document_versions ──────────────────────────────────────────────
DROP POLICY IF EXISTS doc_versions_isolation_policy ON knowledge_document_versions;
CREATE POLICY doc_versions_isolation_policy ON knowledge_document_versions
    FOR ALL
    USING (hotel_id = (SELECT NULLIF(current_setting('app.current_hotel_id', true), '')::UUID))
    WITH CHECK (hotel_id = (SELECT NULLIF(current_setting('app.current_hotel_id', true), '')::UUID));

-- ── document_chunks ──────────────────────────────────────────────────────────
DROP POLICY IF EXISTS document_chunks_isolation ON document_chunks;
CREATE POLICY document_chunks_isolation ON document_chunks
    FOR ALL
    USING (hotel_id = (SELECT NULLIF(current_setting('app.current_hotel_id', true), '')::UUID));

-- ── email_logs ───────────────────────────────────────────────────────────────
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'email_logs') THEN
    EXECUTE 'DROP POLICY IF EXISTS email_logs_isolation ON email_logs';
    EXECUTE 'CREATE POLICY email_logs_isolation ON email_logs
        FOR ALL
        USING (hotel_id = (SELECT NULLIF(current_setting(''app.current_hotel_id'', true), '''')::UUID))';
  END IF;
END $$;

-- ── hotel_model_config ───────────────────────────────────────────────────────
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'hotel_model_config') THEN
    EXECUTE 'DROP POLICY IF EXISTS hotel_model_config_isolation ON hotel_model_config';
    EXECUTE 'CREATE POLICY hotel_model_config_isolation ON hotel_model_config
        FOR ALL
        USING (hotel_id = (SELECT NULLIF(current_setting(''app.current_hotel_id'', true), '''')::UUID))';
  END IF;
END $$;

-- ── hotels (self-referencing isolation) ──────────────────────────────────────
DROP POLICY IF EXISTS hotels_isolation ON hotels;
CREATE POLICY hotels_isolation ON hotels
    FOR ALL
    USING (id = (SELECT NULLIF(current_setting('app.current_hotel_id', true), '')::UUID));


COMMIT;
