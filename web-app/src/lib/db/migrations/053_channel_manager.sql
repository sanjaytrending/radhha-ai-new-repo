-- Migration 053: Enterprise Channel Manager Schema
-- Phase 3A — Channel Manager Core Architecture
BEGIN;

-- ═══════════════════════════════════════════════════════════════
-- 1. Channel Connections — Per-hotel OTA credentials & status
-- ═══════════════════════════════════════════════════════════════
CREATE TABLE IF NOT EXISTS channel_connections (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    hotel_id UUID NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
    provider VARCHAR(50) NOT NULL CHECK (provider IN (
        'booking_com', 'agoda', 'expedia', 'hotels_com',
        'airbnb', 'makemytrip', 'goibibo', 'yatra',
        'cleartrip', 'trip_com'
    )),
    is_active BOOLEAN NOT NULL DEFAULT FALSE,
    -- Encrypted JSONB for API keys, secrets, partner IDs
    credentials JSONB NOT NULL DEFAULT '{}',
    -- OTA's property/hotel identifier
    property_id VARCHAR(255),
    -- Webhook verification secret
    webhook_secret VARCHAR(512),
    -- Sync metadata
    last_sync_at TIMESTAMP WITH TIME ZONE,
    sync_status VARCHAR(30) NOT NULL DEFAULT 'pending' CHECK (sync_status IN (
        'pending', 'syncing', 'synced', 'error', 'disabled'
    )),
    sync_error TEXT,
    -- Configuration
    config JSONB NOT NULL DEFAULT '{}',
    -- Commission tracking
    commission_rate DECIMAL(5, 2) DEFAULT 0.00,
    -- Timestamps
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    -- One connection per provider per hotel
    UNIQUE(hotel_id, provider)
);

-- RLS
ALTER TABLE channel_connections ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS channel_connections_isolation ON channel_connections;
CREATE POLICY channel_connections_isolation ON channel_connections
    FOR ALL
    USING (hotel_id = NULLIF(current_setting('app.current_hotel_id', true), '')::UUID);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_channel_connections_hotel ON channel_connections(hotel_id);
CREATE INDEX IF NOT EXISTS idx_channel_connections_provider ON channel_connections(hotel_id, provider);
CREATE INDEX IF NOT EXISTS idx_channel_connections_active ON channel_connections(hotel_id, is_active) WHERE is_active = TRUE;

-- ═══════════════════════════════════════════════════════════════
-- 2. Channel Bookings — Maps OTA bookings to internal bookings
-- ═══════════════════════════════════════════════════════════════
CREATE TABLE IF NOT EXISTS channel_bookings (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    hotel_id UUID NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
    -- Link to internal booking (nullable until booking is created)
    booking_id UUID REFERENCES bookings(id) ON DELETE SET NULL,
    provider VARCHAR(50) NOT NULL CHECK (provider IN (
        'booking_com', 'agoda', 'expedia', 'hotels_com',
        'airbnb', 'makemytrip', 'goibibo', 'yatra',
        'cleartrip', 'trip_com'
    )),
    -- OTA identifiers
    ota_booking_id VARCHAR(255) NOT NULL,
    ota_confirmation_code VARCHAR(255),
    ota_guest_name VARCHAR(255),
    ota_guest_email VARCHAR(255),
    ota_guest_phone VARCHAR(100),
    -- Full OTA payload for auditing
    ota_payload JSONB NOT NULL DEFAULT '{}',
    -- Processing status
    sync_status VARCHAR(30) NOT NULL DEFAULT 'pending' CHECK (sync_status IN (
        'pending', 'processing', 'confirmed', 'modified', 'cancelled',
        'failed', 'conflict', 'dead_letter'
    )),
    -- Idempotency
    idempotency_key VARCHAR(512) NOT NULL,
    -- Retry tracking
    retry_count INTEGER NOT NULL DEFAULT 0,
    max_retries INTEGER NOT NULL DEFAULT 5,
    next_retry_at TIMESTAMP WITH TIME ZONE,
    last_error TEXT,
    -- Revenue tracking
    ota_total_amount DECIMAL(12, 2),
    ota_commission DECIMAL(12, 2),
    ota_currency VARCHAR(10) DEFAULT 'INR',
    -- Dates from OTA
    ota_check_in DATE,
    ota_check_out DATE,
    -- Timestamps
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    -- Prevent duplicate OTA bookings
    UNIQUE(hotel_id, provider, ota_booking_id),
    -- Idempotency enforcement
    UNIQUE(idempotency_key)
);

-- RLS
ALTER TABLE channel_bookings ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS channel_bookings_isolation ON channel_bookings;
CREATE POLICY channel_bookings_isolation ON channel_bookings
    FOR ALL
    USING (hotel_id = NULLIF(current_setting('app.current_hotel_id', true), '')::UUID);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_channel_bookings_hotel ON channel_bookings(hotel_id);
CREATE INDEX IF NOT EXISTS idx_channel_bookings_provider ON channel_bookings(hotel_id, provider);
CREATE INDEX IF NOT EXISTS idx_channel_bookings_ota_id ON channel_bookings(provider, ota_booking_id);
CREATE INDEX IF NOT EXISTS idx_channel_bookings_booking ON channel_bookings(booking_id) WHERE booking_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_channel_bookings_status ON channel_bookings(sync_status);
CREATE INDEX IF NOT EXISTS idx_channel_bookings_retry ON channel_bookings(next_retry_at) WHERE sync_status IN ('pending', 'failed');
CREATE INDEX IF NOT EXISTS idx_channel_bookings_idempotency ON channel_bookings(idempotency_key);
CREATE INDEX IF NOT EXISTS idx_channel_bookings_dates ON channel_bookings(hotel_id, ota_check_in, ota_check_out);

-- ═══════════════════════════════════════════════════════════════
-- 3. Channel Rate Plans — Per-room-type rate/restriction per channel
-- ═══════════════════════════════════════════════════════════════
CREATE TABLE IF NOT EXISTS channel_rate_plans (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    hotel_id UUID NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
    room_type_id UUID NOT NULL REFERENCES room_types(id) ON DELETE CASCADE,
    provider VARCHAR(50) NOT NULL CHECK (provider IN (
        'booking_com', 'agoda', 'expedia', 'hotels_com',
        'airbnb', 'makemytrip', 'goibibo', 'yatra',
        'cleartrip', 'trip_com'
    )),
    -- OTA's rate plan identifier
    ota_rate_plan_id VARCHAR(255),
    -- OTA's room type identifier
    ota_room_type_id VARCHAR(255),
    -- Rate override (NULL = use base_price from room_types)
    rate_override DECIMAL(12, 2),
    -- Restrictions
    min_stay INTEGER DEFAULT 1 CHECK (min_stay >= 1),
    max_stay INTEGER DEFAULT 365 CHECK (max_stay >= 1),
    stop_sell BOOLEAN NOT NULL DEFAULT FALSE,
    closed_to_arrival BOOLEAN NOT NULL DEFAULT FALSE,
    closed_to_departure BOOLEAN NOT NULL DEFAULT FALSE,
    -- Availability override
    allotment_override INTEGER,
    -- Status
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    -- Timestamps
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    -- One rate plan per room type per provider per hotel
    UNIQUE(hotel_id, room_type_id, provider)
);

-- RLS
ALTER TABLE channel_rate_plans ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS channel_rate_plans_isolation ON channel_rate_plans;
CREATE POLICY channel_rate_plans_isolation ON channel_rate_plans
    FOR ALL
    USING (hotel_id = NULLIF(current_setting('app.current_hotel_id', true), '')::UUID);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_channel_rate_plans_hotel ON channel_rate_plans(hotel_id);
CREATE INDEX IF NOT EXISTS idx_channel_rate_plans_provider ON channel_rate_plans(hotel_id, provider);
CREATE INDEX IF NOT EXISTS idx_channel_rate_plans_room_type ON channel_rate_plans(room_type_id);

-- ═══════════════════════════════════════════════════════════════
-- 4. Channel Sync Jobs — Outbound sync job queue
-- ═══════════════════════════════════════════════════════════════
CREATE TABLE IF NOT EXISTS channel_sync_jobs (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    hotel_id UUID NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
    provider VARCHAR(50) NOT NULL,
    -- Sync type
    sync_type VARCHAR(30) NOT NULL CHECK (sync_type IN (
        'availability', 'rates', 'restrictions', 'inventory', 'full'
    )),
    -- Job status
    status VARCHAR(30) NOT NULL DEFAULT 'queued' CHECK (status IN (
        'queued', 'processing', 'completed', 'failed', 'dead_letter'
    )),
    -- Payload for the sync operation
    payload JSONB NOT NULL DEFAULT '{}',
    -- Result data
    result JSONB,
    -- Retry tracking
    attempts INTEGER NOT NULL DEFAULT 0,
    max_attempts INTEGER NOT NULL DEFAULT 5,
    next_retry_at TIMESTAMP WITH TIME ZONE,
    last_error TEXT,
    -- Execution timing
    started_at TIMESTAMP WITH TIME ZONE,
    completed_at TIMESTAMP WITH TIME ZONE,
    duration_ms INTEGER,
    -- Timestamps
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- RLS
ALTER TABLE channel_sync_jobs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS channel_sync_jobs_isolation ON channel_sync_jobs;
CREATE POLICY channel_sync_jobs_isolation ON channel_sync_jobs
    FOR ALL
    USING (hotel_id = NULLIF(current_setting('app.current_hotel_id', true), '')::UUID);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_channel_sync_jobs_hotel ON channel_sync_jobs(hotel_id);
CREATE INDEX IF NOT EXISTS idx_channel_sync_jobs_status ON channel_sync_jobs(status);
CREATE INDEX IF NOT EXISTS idx_channel_sync_jobs_provider ON channel_sync_jobs(hotel_id, provider);
CREATE INDEX IF NOT EXISTS idx_channel_sync_jobs_queue ON channel_sync_jobs(status, next_retry_at) WHERE status IN ('queued', 'failed');
CREATE INDEX IF NOT EXISTS idx_channel_sync_jobs_created ON channel_sync_jobs(created_at DESC);

-- ═══════════════════════════════════════════════════════════════
-- 5. Channel Logs — Audit trail for all channel operations
-- ═══════════════════════════════════════════════════════════════
CREATE TABLE IF NOT EXISTS channel_logs (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    hotel_id UUID NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
    provider VARCHAR(50) NOT NULL,
    -- Event classification
    event_type VARCHAR(50) NOT NULL CHECK (event_type IN (
        'webhook_received', 'webhook_verified', 'webhook_rejected',
        'booking_created', 'booking_modified', 'booking_cancelled',
        'sync_started', 'sync_completed', 'sync_failed',
        'connection_activated', 'connection_deactivated',
        'rate_updated', 'inventory_updated',
        'retry_scheduled', 'dead_letter',
        'health_check', 'error'
    )),
    -- Severity level
    severity VARCHAR(20) NOT NULL DEFAULT 'info' CHECK (severity IN (
        'debug', 'info', 'warn', 'error', 'critical'
    )),
    -- Event details
    message TEXT NOT NULL,
    -- Associated entities
    channel_booking_id UUID REFERENCES channel_bookings(id) ON DELETE SET NULL,
    sync_job_id UUID REFERENCES channel_sync_jobs(id) ON DELETE SET NULL,
    -- Full request/response for debugging
    request_data JSONB,
    response_data JSONB,
    -- Metadata
    metadata JSONB DEFAULT '{}',
    -- IP address of webhook caller
    ip_address VARCHAR(45),
    -- Timestamps
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- RLS
ALTER TABLE channel_logs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS channel_logs_isolation ON channel_logs;
CREATE POLICY channel_logs_isolation ON channel_logs
    FOR ALL
    USING (hotel_id = NULLIF(current_setting('app.current_hotel_id', true), '')::UUID);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_channel_logs_hotel ON channel_logs(hotel_id);
CREATE INDEX IF NOT EXISTS idx_channel_logs_provider ON channel_logs(hotel_id, provider);
CREATE INDEX IF NOT EXISTS idx_channel_logs_event ON channel_logs(event_type);
CREATE INDEX IF NOT EXISTS idx_channel_logs_severity ON channel_logs(severity) WHERE severity IN ('error', 'critical');
CREATE INDEX IF NOT EXISTS idx_channel_logs_created ON channel_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_channel_logs_booking ON channel_logs(channel_booking_id) WHERE channel_booking_id IS NOT NULL;

-- ═══════════════════════════════════════════════════════════════
-- 6. Function: Fetch next queued sync job (SECURITY DEFINER bypass RLS)
-- ═══════════════════════════════════════════════════════════════
CREATE OR REPLACE FUNCTION fetch_next_channel_sync_job()
RETURNS SETOF channel_sync_jobs AS $$
BEGIN
    RETURN QUERY
    UPDATE channel_sync_jobs
    SET status = 'processing',
        started_at = CURRENT_TIMESTAMP,
        attempts = attempts + 1,
        updated_at = CURRENT_TIMESTAMP
    WHERE id = (
        SELECT id FROM channel_sync_jobs
        WHERE status IN ('queued', 'failed')
          AND (next_retry_at IS NULL OR next_retry_at <= CURRENT_TIMESTAMP)
          AND attempts < max_attempts
        ORDER BY created_at ASC
        LIMIT 1
        FOR UPDATE SKIP LOCKED
    )
    RETURNING *;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- ═══════════════════════════════════════════════════════════════
-- 7. Function: Recover stuck channel sync jobs (>15 min processing)
-- ═══════════════════════════════════════════════════════════════
CREATE OR REPLACE FUNCTION recover_stuck_channel_sync_jobs()
RETURNS INTEGER AS $$
DECLARE
    recovered_count INTEGER;
BEGIN
    UPDATE channel_sync_jobs
    SET status = 'queued',
        next_retry_at = CURRENT_TIMESTAMP + INTERVAL '30 seconds',
        updated_at = CURRENT_TIMESTAMP
    WHERE status = 'processing'
      AND started_at < CURRENT_TIMESTAMP - INTERVAL '15 minutes'
      AND attempts < max_attempts;

    GET DIAGNOSTICS recovered_count = ROW_COUNT;
    RETURN recovered_count;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- ═══════════════════════════════════════════════════════════════
-- 8. Grant permissions to radha_app role
-- ═══════════════════════════════════════════════════════════════
GRANT SELECT, INSERT, UPDATE, DELETE ON channel_connections TO radha_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON channel_bookings TO radha_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON channel_rate_plans TO radha_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON channel_sync_jobs TO radha_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON channel_logs TO radha_app;
GRANT EXECUTE ON FUNCTION fetch_next_channel_sync_job() TO radha_app;
GRANT EXECUTE ON FUNCTION recover_stuck_channel_sync_jobs() TO radha_app;

COMMIT;
