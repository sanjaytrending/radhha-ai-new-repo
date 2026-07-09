-- Phase 5F: Revenue Management System

-- 1. Revenue Metrics (daily aggregation for RMS)
CREATE TABLE IF NOT EXISTS revenue_metrics (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    hotel_id UUID NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
    date DATE NOT NULL,
    adr DECIMAL(10,2) NOT NULL DEFAULT 0.00,
    revpar DECIMAL(10,2) NOT NULL DEFAULT 0.00,
    occupancy_rate DECIMAL(5,2) NOT NULL DEFAULT 0.00,
    total_revenue DECIMAL(12,2) NOT NULL DEFAULT 0.00,
    room_revenue DECIMAL(12,2) NOT NULL DEFAULT 0.00,
    food_beverage_revenue DECIMAL(12,2) NOT NULL DEFAULT 0.00,
    spa_revenue DECIMAL(12,2) NOT NULL DEFAULT 0.00,
    other_revenue DECIMAL(12,2) NOT NULL DEFAULT 0.00,
    pickup_rooms INTEGER NOT NULL DEFAULT 0,
    pickup_revenue DECIMAL(12,2) NOT NULL DEFAULT 0.00,
    total_bookings INTEGER NOT NULL DEFAULT 0,
    cancelled_bookings INTEGER NOT NULL DEFAULT 0,
    no_show_bookings INTEGER NOT NULL DEFAULT 0,
    avg_lead_days DECIMAL(6,2) NOT NULL DEFAULT 0.00,
    avg_length_of_stay DECIMAL(5,2) NOT NULL DEFAULT 0.00,
    total_rooms_available INTEGER NOT NULL DEFAULT 0,
    total_rooms_occupied INTEGER NOT NULL DEFAULT 0,
    total_rooms_out_of_order INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT unique_revenue_metrics UNIQUE (hotel_id, date)
);

-- 2. Dynamic Pricing Rules
CREATE TABLE IF NOT EXISTS dynamic_pricing_rules (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    hotel_id UUID NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
    room_type_id UUID REFERENCES room_types(id) ON DELETE CASCADE,
    name VARCHAR(255) NOT NULL,
    rule_type VARCHAR(50) NOT NULL CHECK (rule_type IN ('occupancy_based', 'seasonal', 'event', 'competitor', 'last_minute', 'early_bird', 'length_of_stay', 'weekend', 'custom')),
    conditions JSONB NOT NULL DEFAULT '{}'::jsonb,
    adjustment_type VARCHAR(50) NOT NULL CHECK (adjustment_type IN ('percentage_increase', 'percentage_decrease', 'fixed_increase', 'fixed_decrease', 'absolute_price')),
    adjustment_value DECIMAL(10,2) NOT NULL,
    min_occupancy DECIMAL(5,2),
    max_occupancy DECIMAL(5,2),
    days_before_checkin INTEGER,
    min_length_of_stay INTEGER,
    max_length_of_stay INTEGER,
    applicable_days JSONB DEFAULT '[]'::jsonb,
    start_date DATE,
    end_date DATE,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    priority INTEGER NOT NULL DEFAULT 5 CHECK (priority >= 1 AND priority <= 10),
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
);

-- 3. Competitor Pricing
CREATE TABLE IF NOT EXISTS competitor_pricing (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    hotel_id UUID NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
    room_type_id UUID REFERENCES room_types(id) ON DELETE CASCADE,
    competitor_name VARCHAR(255) NOT NULL,
    competitor_rate DECIMAL(10,2) NOT NULL,
    currency VARCHAR(10) NOT NULL DEFAULT 'INR',
    source VARCHAR(50) NOT NULL DEFAULT 'manual' CHECK (source IN ('manual', 'ota', 'scraping', 'api')),
    fetched_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT unique_competitor_pricing UNIQUE (hotel_id, room_type_id, competitor_name, fetched_at)
);

-- 4. Demand Forecasts
CREATE TABLE IF NOT EXISTS demand_forecasts (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    hotel_id UUID NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
    forecast_date DATE NOT NULL,
    predicted_occupancy DECIMAL(5,2) NOT NULL DEFAULT 0.00,
    confidence_low DECIMAL(5,2) NOT NULL DEFAULT 0.00,
    confidence_high DECIMAL(5,2) NOT NULL DEFAULT 0.00,
    predicted_adr DECIMAL(10,2) NOT NULL DEFAULT 0.00,
    predicted_revpar DECIMAL(10,2) NOT NULL DEFAULT 0.00,
    demand_level VARCHAR(50) NOT NULL CHECK (demand_level IN ('very_low', 'low', 'medium', 'high', 'very_high')),
    model_version VARCHAR(50) NOT NULL DEFAULT 'v1',
    features JSONB DEFAULT '{}'::jsonb,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT unique_demand_forecast UNIQUE (hotel_id, forecast_date)
);

-- 5. Rate Recommendations
CREATE TABLE IF NOT EXISTS rate_recommendations (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    hotel_id UUID NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
    room_type_id UUID REFERENCES room_types(id) ON DELETE CASCADE,
    recommended_date DATE NOT NULL,
    current_rate DECIMAL(10,2) NOT NULL,
    recommended_rate DECIMAL(10,2) NOT NULL,
    confidence DECIMAL(5,2) NOT NULL DEFAULT 0.00,
    reasoning TEXT,
    factors JSONB DEFAULT '[]'::jsonb,
    is_applied BOOLEAN NOT NULL DEFAULT FALSE,
    applied_at TIMESTAMP WITH TIME ZONE,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_revenue_metrics_hotel_date ON revenue_metrics(hotel_id, date);
CREATE INDEX IF NOT EXISTS idx_revenue_metrics_date ON revenue_metrics(date);
CREATE INDEX IF NOT EXISTS idx_dynamic_pricing_hotel ON dynamic_pricing_rules(hotel_id);
CREATE INDEX IF NOT EXISTS idx_dynamic_pricing_active ON dynamic_pricing_rules(hotel_id, is_active);
CREATE INDEX IF NOT EXISTS idx_competitor_pricing_hotel ON competitor_pricing(hotel_id);
CREATE INDEX IF NOT EXISTS idx_competitor_pricing_room ON competitor_pricing(room_type_id);
CREATE INDEX IF NOT EXISTS idx_demand_forecasts_hotel ON demand_forecasts(hotel_id, forecast_date);
CREATE INDEX IF NOT EXISTS idx_rate_recommendations_hotel ON rate_recommendations(hotel_id);
CREATE INDEX IF NOT EXISTS idx_rate_recommendations_room ON rate_recommendations(room_type_id, recommended_date);

-- RLS
ALTER TABLE revenue_metrics ENABLE ROW LEVEL SECURITY;
ALTER TABLE dynamic_pricing_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE competitor_pricing ENABLE ROW LEVEL SECURITY;
ALTER TABLE demand_forecasts ENABLE ROW LEVEL SECURITY;
ALTER TABLE rate_recommendations ENABLE ROW LEVEL SECURITY;

CREATE POLICY revenue_metrics_isolation ON revenue_metrics FOR ALL USING (hotel_id = NULLIF(current_setting('app.current_hotel_id', true), '')::UUID);
CREATE POLICY dynamic_pricing_isolation ON dynamic_pricing_rules FOR ALL USING (hotel_id = NULLIF(current_setting('app.current_hotel_id', true), '')::UUID);
CREATE POLICY competitor_pricing_isolation ON competitor_pricing FOR ALL USING (hotel_id = NULLIF(current_setting('app.current_hotel_id', true), '')::UUID);
CREATE POLICY demand_forecasts_isolation ON demand_forecasts FOR ALL USING (hotel_id = NULLIF(current_setting('app.current_hotel_id', true), '')::UUID);
CREATE POLICY rate_recommendations_isolation ON rate_recommendations FOR ALL USING (hotel_id = NULLIF(current_setting('app.current_hotel_id', true), '')::UUID);
