-- ============================================================
-- Migration 026: Security Definer Helper Functions for Webhooks
-- ============================================================

-- Function to safely resolve hotel ID from whatsapp account phone_number_id without RLS context
CREATE OR REPLACE FUNCTION get_whatsapp_account_hotel_id(phone_id TEXT)
RETURNS UUID SECURITY DEFINER AS $$
BEGIN
  RETURN (SELECT hotel_id FROM whatsapp_accounts WHERE phone_number_id = phone_id AND is_active = TRUE LIMIT 1);
END;
$$ LANGUAGE plpgsql;

-- Function to safely resolve message, conversation and hotel from message Meta UUID or idempotency key
CREATE OR REPLACE FUNCTION get_message_by_uuid(msg_uuid TEXT)
RETURNS TABLE (id UUID, conversation_id UUID, hotel_id UUID) SECURITY DEFINER AS $$
BEGIN
  RETURN QUERY 
    SELECT m.id, m.conversation_id, c.hotel_id 
    FROM messages m 
    JOIN conversations c ON m.conversation_id = c.id 
    WHERE m.message_uuid = msg_uuid OR m.idempotency_key = msg_uuid
    LIMIT 1;
END;
$$ LANGUAGE plpgsql;

-- Fix security_events RLS policy to allow logging global security events (where hotel_id is null)
DROP POLICY IF EXISTS security_events_isolation ON security_events;
CREATE POLICY security_events_isolation ON security_events
    FOR ALL
    USING (hotel_id IS NULL OR hotel_id = NULLIF(current_setting('app.current_hotel_id', true), '')::UUID);

-- Fix payment_webhook_events RLS policy to allow all actions (system table)
DROP POLICY IF EXISTS payment_webhook_events_policy ON payment_webhook_events;
CREATE POLICY payment_webhook_events_policy ON payment_webhook_events
    FOR ALL
    USING (true);

-- Function to safely resolve payment by razorpay_order_id without RLS context (for webhook processing)
CREATE OR REPLACE FUNCTION get_payment_by_order_id(order_id TEXT)
RETURNS TABLE (id UUID, hotel_id UUID, booking_id UUID, status VARCHAR) SECURITY DEFINER AS $$
BEGIN
  RETURN QUERY
    SELECT p.id, p.hotel_id, p.booking_id, p.status::VARCHAR
    FROM payments p
    WHERE p.razorpay_order_id = order_id
    LIMIT 1;
END;
$$ LANGUAGE plpgsql;

-- Fix background_jobs RLS policy to isolate by hotel_id
DROP POLICY IF EXISTS background_jobs_isolation ON background_jobs;
CREATE POLICY background_jobs_isolation ON background_jobs
    FOR ALL
    USING (hotel_id = NULLIF(current_setting('app.current_hotel_id', true), '')::UUID);

-- Function to safely recover stuck background jobs across all hotels without RLS context
CREATE OR REPLACE FUNCTION recover_stuck_background_jobs()
RETURNS INTEGER SECURITY DEFINER AS $$
DECLARE
  recovered_count INTEGER;
BEGIN
  UPDATE background_jobs
  SET status = 'queued',
      attempts = attempts + 1,
      error = 'Job timed out (stuck in processing for >15 minutes)',
      updated_at = CURRENT_TIMESTAMP
  WHERE status = 'processing'
    AND updated_at <= CURRENT_TIMESTAMP - INTERVAL '15 minutes';
  
  GET DIAGNOSTICS recovered_count = ROW_COUNT;
  RETURN recovered_count;
END;
$$ LANGUAGE plpgsql;





