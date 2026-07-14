CREATE TABLE IF NOT EXISTS revenue_metrics (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    hotel_id UUID NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
    date DATE NOT NULL,
    adr DECIMAL(10,2) NOT NULL DEFAULT 0,
    revpar DECIMAL(10,2) NOT NULL DEFAULT 0,
    occupancy_rate DECIMAL(5,2) NOT NULL DEFAULT 0,
    occupancy_count INTEGER NOT NULL DEFAULT 0,
    total_revenue DECIMAL(12,2) NOT NULL DEFAULT 0,
    room_revenue DECIMAL(12,2) NOT NULL DEFAULT 0,
    food_beverage_revenue DECIMAL(12,2) NOT NULL DEFAULT 0,
    other_revenue DECIMAL(12,2) NOT NULL DEFAULT 0,
    source VARCHAR(50) NOT NULL DEFAULT 'manual' CHECK (source IN ('manual', 'ota', 'scraping', 'api')),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    UNIQUE(hotel_id, date)
);

CREATE TABLE IF NOT EXISTS dynamic_pricing_rules (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    hotel_id UUID NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
    room_type_id UUID NOT NULL REFERENCES room_types(id) ON DELETE CASCADE,
    name VARCHAR(255) NOT NULL,
    rule_type VARCHAR(50) NOT NULL CHECK (rule_type IN ('occupancy', 'seasonal', 'event', 'last_minute', 'length_of_stay', 'channel', 'custom')),
    conditions JSONB NOT NULL DEFAULT '{}',
    adjustment_type VARCHAR(20) NOT NULL DEFAULT 'percentage' CHECK (adjustment_type IN ('percentage', 'fixed', 'dynamic')),
    adjustment_value DECIMAL(10,2) NOT NULL DEFAULT 0,
    min_price DECIMAL(10,2),
    max_price DECIMAL(10,2),
    priority INTEGER NOT NULL DEFAULT 0,
    is_active BOOLEAN NOT NULL DEFAULT true,
    start_date DATE,
    end_date DATE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE TABLE IF NOT EXISTS competitor_pricing (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    hotel_id UUID NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
    competitor_id VARCHAR(255) NOT NULL,
    competitor_name VARCHAR(255) NOT NULL,
    room_type VARCHAR(100) NOT NULL,
    price DECIMAL(10,2) NOT NULL,
    currency VARCHAR(3) NOT NULL DEFAULT 'INR',
    date DATE NOT NULL,
    source VARCHAR(50) NOT NULL DEFAULT 'manual' CHECK (source IN ('manual', 'ota', 'scraping', 'api')),
    metadata JSONB DEFAULT '{}',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE TABLE IF NOT EXISTS demand_forecasts (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    hotel_id UUID NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
    date DATE NOT NULL,
    predicted_occupancy DECIMAL(5,2) NOT NULL DEFAULT 0,
    predicted_adr DECIMAL(10,2) NOT NULL DEFAULT 0,
    predicted_revpar DECIMAL(10,2) NOT NULL DEFAULT 0,
    confidence_lower DECIMAL(5,2) NOT NULL DEFAULT 0,
    confidence_upper DECIMAL(5,2) NOT NULL DEFAULT 0,
    model_version VARCHAR(50) NOT NULL DEFAULT 'v1',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    UNIQUE(hotel_id, date)
);

CREATE TABLE IF NOT EXISTS rate_recommendations (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    hotel_id UUID NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
    room_type_id UUID NOT NULL REFERENCES room_types(id) ON DELETE CASCADE,
    date DATE NOT NULL,
    recommended_rate DECIMAL(10,2) NOT NULL,
    min_rate DECIMAL(10,2) NOT NULL,
    max_rate DECIMAL(10,2) NOT NULL,
    base_rate DECIMAL(10,2) NOT NULL,
    confidence DECIMAL(5,2) NOT NULL DEFAULT 0,
    reasoning TEXT,
    factors JSONB DEFAULT '{}',
    status VARCHAR(20) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'applied', 'rejected', 'overridden')),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
);

ALTER TABLE revenue_metrics ENABLE ROW LEVEL SECURITY;
ALTER TABLE dynamic_pricing_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE competitor_pricing ENABLE ROW LEVEL SECURITY;
ALTER TABLE demand_forecasts ENABLE ROW LEVEL SECURITY;
ALTER TABLE rate_recommendations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS revenue_metrics_isolation ON revenue_metrics;
CREATE POLICY revenue_metrics_isolation ON revenue_metrics FOR ALL USING (hotel_id = NULLIF(current_setting('app.current_hotel_id', true), '')::UUID);
DROP POLICY IF EXISTS dynamic_pricing_rules_isolation ON dynamic_pricing_rules;
CREATE POLICY dynamic_pricing_rules_isolation ON dynamic_pricing_rules FOR ALL USING (hotel_id = NULLIF(current_setting('app.current_hotel_id', true), '')::UUID);
DROP POLICY IF EXISTS competitor_pricing_isolation ON competitor_pricing;
CREATE POLICY competitor_pricing_isolation ON competitor_pricing FOR ALL USING (hotel_id = NULLIF(current_setting('app.current_hotel_id', true), '')::UUID);
DROP POLICY IF EXISTS demand_forecasts_isolation ON demand_forecasts;
CREATE POLICY demand_forecasts_isolation ON demand_forecasts FOR ALL USING (hotel_id = NULLIF(current_setting('app.current_hotel_id', true), '')::UUID);
DROP POLICY IF EXISTS rate_recommendations_isolation ON rate_recommendations;
CREATE POLICY rate_recommendations_isolation ON rate_recommendations FOR ALL USING (hotel_id = NULLIF(current_setting('app.current_hotel_id', true), '')::UUID);

CREATE INDEX IF NOT EXISTS idx_revenue_metrics_hotel_date ON revenue_metrics(hotel_id, date);
CREATE INDEX IF NOT EXISTS idx_dynamic_pricing_rules_hotel ON dynamic_pricing_rules(hotel_id);
CREATE INDEX IF NOT EXISTS idx_competitor_pricing_hotel_date ON competitor_pricing(hotel_id, date);
CREATE INDEX IF NOT EXISTS idx_demand_forecasts_hotel_date ON demand_forecasts(hotel_id, date);
CREATE INDEX IF NOT EXISTS idx_rate_recommendations_hotel_date ON rate_recommendations(hotel_id, date);
