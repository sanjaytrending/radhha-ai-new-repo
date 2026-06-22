-- ============================================================
-- Migration 019: Force Row-Level Security on Tenant Tables
-- Radha AI Phase 15 — Security Hardening
-- ============================================================

-- Force RLS on all tenant-isolated business tables
ALTER TABLE users FORCE ROW LEVEL SECURITY;
ALTER TABLE bookings FORCE ROW LEVEL SECURITY;
ALTER TABLE guests FORCE ROW LEVEL SECURITY;
ALTER TABLE conversations FORCE ROW LEVEL SECURITY;
ALTER TABLE messages FORCE ROW LEVEL SECURITY;
ALTER TABLE rooms FORCE ROW LEVEL SECURITY;
ALTER TABLE room_types FORCE ROW LEVEL SECURITY;
ALTER TABLE room_blocks FORCE ROW LEVEL SECURITY;
ALTER TABLE payments FORCE ROW LEVEL SECURITY;
ALTER TABLE knowledge_documents FORCE ROW LEVEL SECURITY;
ALTER TABLE embeddings FORCE ROW LEVEL SECURITY;
ALTER TABLE staff FORCE ROW LEVEL SECURITY;
ALTER TABLE notifications FORCE ROW LEVEL SECURITY;
ALTER TABLE analytics FORCE ROW LEVEL SECURITY;
ALTER TABLE handover_logs FORCE ROW LEVEL SECURITY;
ALTER TABLE ai_token_logs FORCE ROW LEVEL SECURITY;
ALTER TABLE whatsapp_templates FORCE ROW LEVEL SECURITY;
ALTER TABLE whatsapp_accounts FORCE ROW LEVEL SECURITY;
ALTER TABLE whatsapp_message_costs FORCE ROW LEVEL SECURITY;
ALTER TABLE booking_history FORCE ROW LEVEL SECURITY;
ALTER TABLE analytics_events FORCE ROW LEVEL SECURITY;

-- Force RLS on security, session, and audit tracking tables
ALTER TABLE user_sessions FORCE ROW LEVEL SECURITY;
ALTER TABLE security_events FORCE ROW LEVEL SECURITY;
ALTER TABLE rate_limits FORCE ROW LEVEL SECURITY;
ALTER TABLE audit_logs FORCE ROW LEVEL SECURITY;
ALTER TABLE whatsapp_webhook_replay FORCE ROW LEVEL SECURITY;

-- Force RLS on system webhook tables
ALTER TABLE payment_webhook_events FORCE ROW LEVEL SECURITY;
