-- Migration 054: Channel Manager Webhook Helpers
BEGIN;

-- Helper to safely resolve hotel ID and connection details from provider and property ID without RLS context
CREATE OR REPLACE FUNCTION lookup_channel_connection(p_provider VARCHAR, p_property_id VARCHAR)
RETURNS TABLE (
    id UUID,
    hotel_id UUID,
    is_active BOOLEAN,
    credentials JSONB,
    property_id VARCHAR,
    webhook_secret VARCHAR,
    config JSONB,
    commission_rate DECIMAL
) SECURITY DEFINER AS $$
BEGIN
    RETURN QUERY
    SELECT c.id, c.hotel_id, c.is_active, c.credentials, c.property_id, c.webhook_secret, c.config, c.commission_rate
    FROM channel_connections c
    WHERE c.provider = p_provider AND c.property_id = p_property_id;
END;
$$ LANGUAGE plpgsql;

-- Helper to safely resolve hotel ID and booking details from provider and ota_booking_id without RLS context
CREATE OR REPLACE FUNCTION lookup_channel_booking(p_provider VARCHAR, p_ota_booking_id VARCHAR)
RETURNS TABLE (
    id UUID,
    hotel_id UUID,
    booking_id UUID,
    sync_status VARCHAR,
    idempotency_key VARCHAR
) SECURITY DEFINER AS $$
BEGIN
    RETURN QUERY
    SELECT cb.id, cb.hotel_id, cb.booking_id, cb.sync_status::VARCHAR, cb.idempotency_key
    FROM channel_bookings cb
    WHERE cb.provider = p_provider AND cb.ota_booking_id = p_ota_booking_id;
END;
$$ LANGUAGE plpgsql;

-- Grant execution permissions
GRANT EXECUTE ON FUNCTION lookup_channel_connection(VARCHAR, VARCHAR) TO radha_app;
GRANT EXECUTE ON FUNCTION lookup_channel_booking(VARCHAR, VARCHAR) TO radha_app;

COMMIT;
