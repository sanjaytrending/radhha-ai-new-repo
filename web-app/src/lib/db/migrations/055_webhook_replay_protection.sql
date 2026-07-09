-- Migration 055: Webhook Replay Protection Schema
BEGIN;

CREATE TABLE IF NOT EXISTS channel_webhook_events (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    provider VARCHAR(50) NOT NULL,
    event_id VARCHAR(255) NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(provider, event_id)
);

CREATE OR REPLACE FUNCTION register_webhook_event(p_provider VARCHAR, p_event_id VARCHAR)
RETURNS BOOLEAN SECURITY DEFINER AS $$
BEGIN
    INSERT INTO channel_webhook_events (provider, event_id)
    VALUES (p_provider, p_event_id);
    RETURN TRUE;
EXCEPTION WHEN unique_violation THEN
    RETURN FALSE;
END;
$$ LANGUAGE plpgsql;

GRANT SELECT, INSERT ON channel_webhook_events TO radha_app;
GRANT EXECUTE ON FUNCTION register_webhook_event(VARCHAR, VARCHAR) TO radha_app;

COMMIT;
