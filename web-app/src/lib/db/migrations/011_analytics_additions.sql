-- Phase 11 Analytics Additions Schema Migration

-- 1. Alter daily_pms_metrics to add advanced columns
ALTER TABLE daily_pms_metrics ADD COLUMN IF NOT EXISTS booking_sources JSONB NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE daily_pms_metrics ADD COLUMN IF NOT EXISTS daily_revenue DECIMAL(10, 2) NOT NULL DEFAULT 0.00;
ALTER TABLE daily_pms_metrics ADD COLUMN IF NOT EXISTS monthly_revenue DECIMAL(10, 2) NOT NULL DEFAULT 0.00;
ALTER TABLE daily_pms_metrics ADD COLUMN IF NOT EXISTS outstanding_payments DECIMAL(10, 2) NOT NULL DEFAULT 0.00;
ALTER TABLE daily_pms_metrics ADD COLUMN IF NOT EXISTS refunds DECIMAL(10, 2) NOT NULL DEFAULT 0.00;
ALTER TABLE daily_pms_metrics ADD COLUMN IF NOT EXISTS conversations_handled INTEGER NOT NULL DEFAULT 0;
ALTER TABLE daily_pms_metrics ADD COLUMN IF NOT EXISTS escalation_rate DECIMAL(5, 2) NOT NULL DEFAULT 0.00;
ALTER TABLE daily_pms_metrics ADD COLUMN IF NOT EXISTS token_usage INTEGER NOT NULL DEFAULT 0;
ALTER TABLE daily_pms_metrics ADD COLUMN IF NOT EXISTS ai_cost DECIMAL(10, 6) NOT NULL DEFAULT 0.000000;
ALTER TABLE daily_pms_metrics ADD COLUMN IF NOT EXISTS whatsapp_cost DECIMAL(10, 4) NOT NULL DEFAULT 0.0000;
ALTER TABLE daily_pms_metrics ADD COLUMN IF NOT EXISTS guest_stats JSONB NOT NULL DEFAULT '{}'::jsonb;
-- Nullable, no default: guest_satisfaction reflects a real guest_feedback average for the
-- day. Absence of feedback must read as "no data" (NULL), never a fabricated score — a
-- NOT NULL DEFAULT here would either violate the constraint (app passes NULL when there's
-- no feedback) or silently render a fake perfect rating on days with no reviews.
ALTER TABLE daily_pms_metrics ADD COLUMN IF NOT EXISTS guest_satisfaction DECIMAL(3, 2) CHECK (guest_satisfaction >= 0.00 AND guest_satisfaction <= 5.00);
ALTER TABLE daily_pms_metrics ADD COLUMN IF NOT EXISTS forecast_occupancy DECIMAL(5, 2) NOT NULL DEFAULT 0.00;
ALTER TABLE daily_pms_metrics ADD COLUMN IF NOT EXISTS forecast_revenue DECIMAL(10, 2) NOT NULL DEFAULT 0.00;

-- 2. Create daily_staff_metrics table for granular staff evaluation
CREATE TABLE IF NOT EXISTS daily_staff_metrics (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    hotel_id UUID NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
    staff_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    date DATE NOT NULL,
    conversations_handled INTEGER NOT NULL DEFAULT 0,
    takeovers_count INTEGER NOT NULL DEFAULT 0,
    avg_response_seconds INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT unique_hotel_staff_date UNIQUE (hotel_id, staff_id, date)
);

-- Index for staff metrics
CREATE INDEX IF NOT EXISTS idx_staff_metrics_hotel_date ON daily_staff_metrics(hotel_id, date DESC);

-- 3. Create hotel_kpis table for property benchmark comparisons
CREATE TABLE IF NOT EXISTS hotel_kpis (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    hotel_id UUID NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
    target_occupancy DECIMAL(5, 2) NOT NULL DEFAULT 75.00,
    target_adr DECIMAL(10, 2) NOT NULL DEFAULT 150.00,
    target_revpar DECIMAL(10, 2) NOT NULL DEFAULT 112.50,
    target_revenue DECIMAL(10, 2) NOT NULL DEFAULT 50000.00,
    target_deflection_rate DECIMAL(5, 2) NOT NULL DEFAULT 60.00,
    target_satisfaction DECIMAL(3, 2) NOT NULL DEFAULT 4.50,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT unique_hotel_kpi UNIQUE (hotel_id)
);

-- 4. Create pms_reports table
CREATE TABLE IF NOT EXISTS pms_reports (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    hotel_id UUID NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
    report_type VARCHAR(50) NOT NULL CHECK (report_type IN ('daily', 'weekly', 'monthly')),
    date DATE NOT NULL,
    generated_from DATE NOT NULL,
    generated_to DATE NOT NULL,
    data JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT unique_hotel_report_date UNIQUE (hotel_id, report_type, date)
);

CREATE INDEX IF NOT EXISTS idx_pms_reports_hotel_date ON pms_reports(hotel_id, report_type, date DESC);

-- 5. Enable RLS on new tables
ALTER TABLE daily_staff_metrics ENABLE ROW LEVEL SECURITY;
ALTER TABLE hotel_kpis ENABLE ROW LEVEL SECURITY;
ALTER TABLE pms_reports ENABLE ROW LEVEL SECURITY;

-- Create Tenant isolation policies
DROP POLICY IF EXISTS staff_metrics_isolation ON daily_staff_metrics;
CREATE POLICY staff_metrics_isolation ON daily_staff_metrics
    FOR ALL
    USING (hotel_id = CAST(current_setting('app.current_hotel_id', true) AS UUID));

DROP POLICY IF EXISTS hotel_kpis_isolation ON hotel_kpis;
CREATE POLICY hotel_kpis_isolation ON hotel_kpis
    FOR ALL
    USING (hotel_id = CAST(current_setting('app.current_hotel_id', true) AS UUID));

DROP POLICY IF EXISTS pms_reports_isolation ON pms_reports;
CREATE POLICY pms_reports_isolation ON pms_reports
    FOR ALL
    USING (hotel_id = CAST(current_setting('app.current_hotel_id', true) AS UUID));

-- 6. Create analytics_events table
CREATE TABLE IF NOT EXISTS analytics_events (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    hotel_id UUID NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
    event_name VARCHAR(100) NOT NULL,
    entity_type VARCHAR(100),
    entity_id UUID,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    timestamp TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_analytics_events_hotel ON analytics_events(hotel_id);

ALTER TABLE analytics_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS analytics_events_isolation ON analytics_events;
CREATE POLICY analytics_events_isolation ON analytics_events
    FOR ALL
    USING (hotel_id = CAST(current_setting('app.current_hotel_id', true) AS UUID));
-- 7. Update background_jobs job_type CHECK constraint to support 'generate_report'
ALTER TABLE background_jobs DROP CONSTRAINT IF EXISTS background_jobs_job_type_check;
ALTER TABLE background_jobs ADD CONSTRAINT background_jobs_job_type_check 
    CHECK (job_type IN ('media_processing', 'virus_scanning', 'voice_transcription', 'template_sync', 'generate_report'));
