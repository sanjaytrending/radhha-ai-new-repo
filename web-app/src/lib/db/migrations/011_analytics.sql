-- Phase 11 Analytics Schema Migration
CREATE TABLE IF NOT EXISTS daily_pms_metrics (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    hotel_id UUID NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
    date DATE NOT NULL,
    adr DECIMAL(10, 2) NOT NULL DEFAULT 0.00,
    revpar DECIMAL(10, 2) NOT NULL DEFAULT 0.00,
    occupancy_rate DECIMAL(5, 2) NOT NULL DEFAULT 0.00,
    total_bookings_count INTEGER NOT NULL DEFAULT 0,
    deflection_rate DECIMAL(5, 2) NOT NULL DEFAULT 0.00,
    avg_staff_response_seconds INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT unique_hotel_date UNIQUE (hotel_id, date)
);

-- Indexes for performance reports queries
CREATE INDEX IF NOT EXISTS idx_pms_metrics_hotel_date ON daily_pms_metrics(hotel_id, date DESC);

-- Enable Tenant Row Level Security (RLS)
ALTER TABLE daily_pms_metrics ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tenant_isolation_policy ON daily_pms_metrics;
CREATE POLICY tenant_isolation_policy ON daily_pms_metrics
    FOR ALL
    USING (hotel_id = CAST(current_setting('app.current_hotel_id', true) AS UUID));
