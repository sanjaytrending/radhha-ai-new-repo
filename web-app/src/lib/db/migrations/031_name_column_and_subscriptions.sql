-- ============================================================
-- Migration 031: Add name column to users + Create subscriptions table
-- Radha AI — Critical Fixes for Registration & Login Flow
-- ============================================================

-- 1. Add name column to users table
ALTER TABLE users ADD COLUMN IF NOT EXISTS name VARCHAR(255);

-- 2. Create subscriptions table for trial/plan tracking
CREATE TABLE IF NOT EXISTS subscriptions (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    hotel_id UUID NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
    plan_type VARCHAR(50) NOT NULL DEFAULT 'trial' CHECK (plan_type IN ('trial', 'starter', 'professional', 'enterprise')),
    status VARCHAR(50) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'canceled', 'expired', 'past_due')),
    trial_ends_at TIMESTAMP WITH TIME ZONE NOT NULL,
    current_period_start TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    current_period_end TIMESTAMP WITH TIME ZONE NOT NULL,
    canceled_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT unique_hotel_subscription UNIQUE (hotel_id)
);

-- 3. Create default dashboard_config settings
CREATE TABLE IF NOT EXISTS dashboard_config (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    hotel_id UUID NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
    config JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT unique_hotel_dashboard_config UNIQUE (hotel_id)
);

-- 4. Grant permissions to radha_app
GRANT SELECT, INSERT, UPDATE, DELETE ON subscriptions TO radha_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON dashboard_config TO radha_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO radha_app;

-- 5. Enable RLS on new tables
ALTER TABLE subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE dashboard_config ENABLE ROW LEVEL SECURITY;

-- 6. RLS policies for subscriptions
DROP POLICY IF EXISTS subscriptions_isolation ON subscriptions;
CREATE POLICY subscriptions_isolation ON subscriptions
    FOR ALL
    USING (hotel_id = NULLIF(current_setting('app.current_hotel_id', true), '')::UUID);

-- 7. RLS policies for dashboard_config
DROP POLICY IF EXISTS dashboard_config_isolation ON dashboard_config;
CREATE POLICY dashboard_config_isolation ON dashboard_config
    FOR ALL
    USING (hotel_id = NULLIF(current_setting('app.current_hotel_id', true), '')::UUID);

-- 8. Force RLS
ALTER TABLE subscriptions FORCE ROW LEVEL SECURITY;
ALTER TABLE dashboard_config FORCE ROW LEVEL SECURITY;

-- 9. Create indexes
CREATE INDEX IF NOT EXISTS idx_subscriptions_hotel ON subscriptions(hotel_id);
CREATE INDEX IF NOT EXISTS idx_subscriptions_status ON subscriptions(status);
CREATE INDEX IF NOT EXISTS idx_dashboard_config_hotel ON dashboard_config(hotel_id);
