-- Phase 12 Security Polish Migration Schema

-- 1. Alter users table to add auth lockout, verification, and MFA columns
ALTER TABLE users ADD COLUMN IF NOT EXISTS failed_login_attempts INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN IF NOT EXISTS locked_until TIMESTAMP WITH TIME ZONE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS email_verified BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS last_login_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS mfa_secret_encrypted TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS mfa_enabled BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS mfa_backup_codes JSONB NOT NULL DEFAULT '[]'::jsonb;

-- 2. Create user_sessions table for telemetry-backed session tracking
CREATE TABLE IF NOT EXISTS user_sessions (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    hotel_id UUID NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
    session_token_hash VARCHAR(255) UNIQUE NOT NULL,
    refresh_token_hash VARCHAR(255),
    ip_address VARCHAR(50),
    user_agent TEXT,
    device_name VARCHAR(100),
    country VARCHAR(100),
    city VARCHAR(100),
    last_active_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
    revoked BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
);

-- Index for sessions lookup
CREATE INDEX IF NOT EXISTS idx_user_sessions_lookup ON user_sessions(session_token_hash);
CREATE INDEX IF NOT EXISTS idx_user_sessions_hotel ON user_sessions(hotel_id);

-- 3. Create security_events table for monitoring breaches and abuse
CREATE TABLE IF NOT EXISTS security_events (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    hotel_id UUID REFERENCES hotels(id) ON DELETE CASCADE,
    user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    event_type VARCHAR(100) NOT NULL CHECK (event_type IN (
        'failed_login', 'suspicious_login', 'csrf_violation', 
        'invalid_webhook_signature', 'permission_denial', 
        'session_hijack_attempt', 'rate_limit_violation', 
        'api_abuse_detected', 'excessive_file_uploads'
    )),
    severity VARCHAR(50) NOT NULL DEFAULT 'low' CHECK (severity IN ('low', 'medium', 'high', 'critical')),
    ip_address VARCHAR(50) NOT NULL,
    details JSONB NOT NULL DEFAULT '{}'::jsonb,
    resolved BOOLEAN NOT NULL DEFAULT FALSE,
    resolved_at TIMESTAMP WITH TIME ZONE,
    resolved_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_security_events_hotel_severity ON security_events(hotel_id, severity);
CREATE INDEX IF NOT EXISTS idx_security_events_created ON security_events(created_at DESC);

-- 4. Create rate_limits table for token-bucket rate limiter storage
CREATE TABLE IF NOT EXISTS rate_limits (
    rate_key VARCHAR(255) PRIMARY KEY,
    hotel_id UUID REFERENCES hotels(id) ON DELETE CASCADE,
    tokens DECIMAL(10, 4) NOT NULL,
    last_refilled_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
);

-- 5. Ensure audit_logs table exists and possesses the expanded HTTP parameters
CREATE TABLE IF NOT EXISTS audit_logs (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    hotel_id UUID NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
    user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    action VARCHAR(100) NOT NULL,
    entity_type VARCHAR(100) NOT NULL,
    entity_id UUID NOT NULL,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    timestamp TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
);

ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS request_id VARCHAR(100);
ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS ip_address VARCHAR(50);
ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS user_agent TEXT;

CREATE INDEX IF NOT EXISTS idx_audit_logs_hotel_time ON audit_logs(hotel_id, timestamp DESC);

-- 6. Create whatsapp_webhook_replay table for Meta message duplicate prevention
CREATE TABLE IF NOT EXISTS whatsapp_webhook_replay (
    webhook_message_id VARCHAR(255) PRIMARY KEY,
    hotel_id UUID NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
    received_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
);

-- 7. Configure Row-Level Security (RLS) policies
ALTER TABLE user_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE security_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE rate_limits ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE whatsapp_webhook_replay ENABLE ROW LEVEL SECURITY;

-- Session Isolation Policy
DROP POLICY IF EXISTS user_sessions_isolation ON user_sessions;
CREATE POLICY user_sessions_isolation ON user_sessions
    FOR ALL
    USING (hotel_id = NULLIF(current_setting('app.current_hotel_id', true), '')::UUID);

-- Security Events Isolation Policy
DROP POLICY IF EXISTS security_events_isolation ON security_events;
CREATE POLICY security_events_isolation ON security_events
    FOR ALL
    USING (hotel_id = NULLIF(current_setting('app.current_hotel_id', true), '')::UUID);

-- Rate Limits Isolation Policy (supports global IP checks without hotel scope)
DROP POLICY IF EXISTS rate_limits_isolation ON rate_limits;
CREATE POLICY rate_limits_isolation ON rate_limits
    FOR ALL
    USING (hotel_id IS NULL OR hotel_id = NULLIF(current_setting('app.current_hotel_id', true), '')::UUID);

-- Audit Logs Isolation Policy
DROP POLICY IF EXISTS audit_logs_isolation ON audit_logs;
CREATE POLICY audit_logs_isolation ON audit_logs
    FOR ALL
    USING (hotel_id = NULLIF(current_setting('app.current_hotel_id', true), '')::UUID);

-- Replay Webhook Isolation Policy
DROP POLICY IF EXISTS webhook_replay_isolation ON whatsapp_webhook_replay;
CREATE POLICY webhook_replay_isolation ON whatsapp_webhook_replay
    FOR ALL
    USING (hotel_id = NULLIF(current_setting('app.current_hotel_id', true), '')::UUID);
