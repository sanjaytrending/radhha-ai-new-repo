-- Phase 6A-6L: Revenue Management System (RMS)
-- Enterprise-grade AI-driven Revenue Management

-- 1. Competitor Profiles
CREATE TABLE IF NOT EXISTS competitor_profiles (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    hotel_id UUID NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
    competitor_name VARCHAR(255) NOT NULL,
    star_rating DECIMAL(2,1) NOT NULL DEFAULT 3.0,
    distance_km DECIMAL(6,2),
    brand VARCHAR(255),
    website VARCHAR(500),
    pricing_strategy VARCHAR(50) DEFAULT 'dynamic' CHECK (pricing_strategy IN ('premium', 'competitive', 'budget', 'dynamic', 'unknown')),
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT unique_competitor_profile UNIQUE (hotel_id, competitor_name)
);

-- 2. Competitor Room Category Mapping
CREATE TABLE IF NOT EXISTS competitor_room_categories (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    competitor_id UUID NOT NULL REFERENCES competitor_profiles(id) ON DELETE CASCADE,
    category_name VARCHAR(255) NOT NULL,
    our_room_type_id UUID REFERENCES room_types(id) ON DELETE SET NULL,
    current_price DECIMAL(10,2) NOT NULL DEFAULT 0.00,
    historical_price DECIMAL(10,2) NOT NULL DEFAULT 0.00,
    weekend_price DECIMAL(10,2),
    festival_price DECIMAL(10,2),
    corporate_rate DECIMAL(10,2),
    ota_rate DECIMAL(10,2),
    currency VARCHAR(10) NOT NULL DEFAULT 'INR',
    last_updated TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
);

-- 3. Pickup Analysis
CREATE TABLE IF NOT EXISTS pickup_analysis (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    hotel_id UUID NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
    date DATE NOT NULL,
    new_reservations INTEGER NOT NULL DEFAULT 0,
    cancellations INTEGER NOT NULL DEFAULT 0,
    net_pickup INTEGER NOT NULL DEFAULT 0,
    booking_window_days DECIMAL(6,2) DEFAULT 0,
    lead_time_days DECIMAL(6,2) DEFAULT 0,
    pace_vs_last_year DECIMAL(6,2) DEFAULT 0,
    pace_vs_last_month DECIMAL(6,2) DEFAULT 0,
    pace_vs_forecast DECIMAL(6,2) DEFAULT 0,
    pickup_revenue DECIMAL(12,2) DEFAULT 0,
    channel_breakdown JSONB DEFAULT '{}'::jsonb,
    room_type_breakdown JSONB DEFAULT '{}'::jsonb,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT unique_pickup_analysis UNIQUE (hotel_id, date)
);

-- 4. Demand Factors
CREATE TABLE IF NOT EXISTS demand_factors (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    hotel_id UUID NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
    date DATE NOT NULL,
    factor_type VARCHAR(50) NOT NULL CHECK (factor_type IN (
        'event', 'holiday', 'festival', 'weather', 'season', 'competitor',
        'ota_demand', 'search_trends', 'group_booking', 'corporate', 'other'
    )),
    factor_name VARCHAR(255) NOT NULL,
    impact VARCHAR(20) NOT NULL CHECK (impact IN ('high', 'medium', 'low')),
    description TEXT,
    expected_occupancy_impact DECIMAL(5,2),
    expected_adr_impact DECIMAL(5,2),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT unique_demand_factor UNIQUE (hotel_id, date, factor_type, factor_name)
);

-- 5. Enhanced Pricing Rules (extending dynamic_pricing_rules)
CREATE TABLE IF NOT EXISTS pricing_rule_schedules (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    rule_id UUID NOT NULL REFERENCES dynamic_pricing_rules(id) ON DELETE CASCADE,
    hotel_id UUID NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
    day_of_week JSONB DEFAULT '[]'::jsonb,
    start_time TIME,
    end_time TIME,
    channel_ids JSONB DEFAULT '[]'::jsonb,
    hotel_ids JSONB DEFAULT '[]'::jsonb,
    min_stay INTEGER DEFAULT 1,
    max_stay INTEGER,
    advance_booking_min INTEGER,
    advance_booking_max INTEGER,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
);

-- 6. Revenue Advisor Recommendations (AI-generated advice)
CREATE TABLE IF NOT EXISTS revenue_advisor_recommendations (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    hotel_id UUID NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
    recommendation_type VARCHAR(50) NOT NULL CHECK (recommendation_type IN (
        'rate_change', 'promotion', 'stop_sell', 'min_stay', 'inventory_allocation',
        'underpriced_alert', 'overpriced_alert', 'revenue_opportunity', 'pricing_strategy'
    )),
    title VARCHAR(255) NOT NULL,
    description TEXT NOT NULL,
    reasoning TEXT,
    expected_revenue_impact DECIMAL(12,2),
    expected_occupancy_impact DECIMAL(5,2),
    confidence_score DECIMAL(5,2) DEFAULT 0.00,
    priority VARCHAR(20) NOT NULL DEFAULT 'medium' CHECK (priority IN ('critical', 'high', 'medium', 'low')),
    status VARCHAR(20) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'applied', 'dismissed', 'expired')),
    room_type_id UUID REFERENCES room_types(id) ON DELETE CASCADE,
    suggested_rate DECIMAL(10,2),
    current_rate DECIMAL(10,2),
    applicable_date DATE,
    expiry_date DATE,
    metadata JSONB DEFAULT '{}'::jsonb,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
);

-- 7. Revenue Reports
CREATE TABLE IF NOT EXISTS revenue_reports (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    hotel_id UUID NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
    report_type VARCHAR(50) NOT NULL CHECK (report_type IN (
        'revenue', 'occupancy', 'adr', 'revpar', 'pickup', 'forecast',
        'channel_revenue', 'competitor_comparison', 'dynamic_pricing', 'ai_recommendations',
        'kpi_summary', 'custom'
    )),
    format VARCHAR(10) NOT NULL CHECK (format IN ('csv', 'xlsx', 'pdf')),
    date_range_start DATE NOT NULL,
    date_range_end DATE NOT NULL,
    file_path TEXT,
    file_size_bytes INTEGER,
    generated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    generated_by UUID REFERENCES users(id) ON DELETE SET NULL,
    parameters JSONB DEFAULT '{}'::jsonb,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
);

-- 8. Scheduled Reports
CREATE TABLE IF NOT EXISTS scheduled_reports (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    hotel_id UUID NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
    report_type VARCHAR(50) NOT NULL,
    format VARCHAR(10) NOT NULL DEFAULT 'pdf',
    frequency VARCHAR(50) NOT NULL CHECK (frequency IN ('daily', 'weekly', 'monthly', 'quarterly', 'yearly')),
    recipients JSONB NOT NULL DEFAULT '[]'::jsonb,
    subject VARCHAR(500),
    body TEXT,
    next_run_at TIMESTAMP WITH TIME ZONE NOT NULL,
    last_run_at TIMESTAMP WITH TIME ZONE,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    parameters JSONB DEFAULT '{}'::jsonb,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
);

-- 9. RMS Events (for auditing and webhook triggers)
CREATE TABLE IF NOT EXISTS rms_events (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    hotel_id UUID NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
    event_type VARCHAR(50) NOT NULL CHECK (event_type IN (
        'booking_created', 'booking_cancelled', 'rate_changed', 'occupancy_threshold',
        'festival_detected', 'competitor_price_updated', 'forecast_generated',
        'recommendation_generated', 'report_generated', 'pricing_rule_triggered',
        'pickup_alert', 'demand_alert', 'revenue_opportunity'
    )),
    event_data JSONB NOT NULL DEFAULT '{}'::jsonb,
    severity VARCHAR(20) NOT NULL DEFAULT 'info' CHECK (severity IN ('info', 'warning', 'critical')),
    is_read BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
);

-- 10. Inventory Allocations (for RMS inventory management)
CREATE TABLE IF NOT EXISTS inventory_allocations (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    hotel_id UUID NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
    room_type_id UUID NOT NULL REFERENCES room_types(id) ON DELETE CASCADE,
    date DATE NOT NULL,
    total_inventory INTEGER NOT NULL DEFAULT 0,
    available_inventory INTEGER NOT NULL DEFAULT 0,
    booked_inventory INTEGER NOT NULL DEFAULT 0,
    blocked_inventory INTEGER NOT NULL DEFAULT 0,
    ooo_inventory INTEGER NOT NULL DEFAULT 0,
    overbooking_allowed INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT unique_inventory_allocation UNIQUE (hotel_id, room_type_id, date)
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_competitor_profiles_hotel ON competitor_profiles(hotel_id);
CREATE INDEX IF NOT EXISTS idx_competitor_categories_competitor ON competitor_room_categories(competitor_id);
CREATE INDEX IF NOT EXISTS idx_pickup_analysis_hotel_date ON pickup_analysis(hotel_id, date);
CREATE INDEX IF NOT EXISTS idx_demand_factors_hotel_date ON demand_factors(hotel_id, date);
CREATE INDEX IF NOT EXISTS idx_demand_factors_type ON demand_factors(factor_type);
CREATE INDEX IF NOT EXISTS idx_pricing_rule_schedules_rule ON pricing_rule_schedules(rule_id);
CREATE INDEX IF NOT EXISTS idx_revenue_advisor_hotel ON revenue_advisor_recommendations(hotel_id, status);
CREATE INDEX IF NOT EXISTS idx_revenue_advisor_type ON revenue_advisor_recommendations(recommendation_type);
CREATE INDEX IF NOT EXISTS idx_revenue_reports_hotel ON revenue_reports(hotel_id, report_type);
CREATE INDEX IF NOT EXISTS idx_scheduled_reports_hotel ON scheduled_reports(hotel_id, is_active);
CREATE INDEX IF NOT EXISTS idx_scheduled_reports_next_run ON scheduled_reports(next_run_at) WHERE is_active = TRUE;
CREATE INDEX IF NOT EXISTS idx_rms_events_hotel ON rms_events(hotel_id, created_at);
CREATE INDEX IF NOT EXISTS idx_rms_events_type ON rms_events(event_type);
CREATE INDEX IF NOT EXISTS idx_inventory_allocations_hotel ON inventory_allocations(hotel_id, room_type_id, date);

-- RLS
ALTER TABLE competitor_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE competitor_room_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE pickup_analysis ENABLE ROW LEVEL SECURITY;
ALTER TABLE demand_factors ENABLE ROW LEVEL SECURITY;
ALTER TABLE pricing_rule_schedules ENABLE ROW LEVEL SECURITY;
ALTER TABLE revenue_advisor_recommendations ENABLE ROW LEVEL SECURITY;
ALTER TABLE revenue_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE scheduled_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE rms_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE inventory_allocations ENABLE ROW LEVEL SECURITY;

CREATE POLICY competitor_profiles_isolation ON competitor_profiles FOR ALL USING (hotel_id = NULLIF(current_setting('app.current_hotel_id', true), '')::UUID);
CREATE POLICY competitor_room_categories_isolation ON competitor_room_categories FOR ALL USING (competitor_id IN (SELECT id FROM competitor_profiles WHERE hotel_id = NULLIF(current_setting('app.current_hotel_id', true), '')::UUID));
CREATE POLICY pickup_analysis_isolation ON pickup_analysis FOR ALL USING (hotel_id = NULLIF(current_setting('app.current_hotel_id', true), '')::UUID);
CREATE POLICY demand_factors_isolation ON demand_factors FOR ALL USING (hotel_id = NULLIF(current_setting('app.current_hotel_id', true), '')::UUID);
CREATE POLICY pricing_rule_schedules_isolation ON pricing_rule_schedules FOR ALL USING (hotel_id = NULLIF(current_setting('app.current_hotel_id', true), '')::UUID);
CREATE POLICY revenue_advisor_recommendations_isolation ON revenue_advisor_recommendations FOR ALL USING (hotel_id = NULLIF(current_setting('app.current_hotel_id', true), '')::UUID);
CREATE POLICY revenue_reports_isolation ON revenue_reports FOR ALL USING (hotel_id = NULLIF(current_setting('app.current_hotel_id', true), '')::UUID);
CREATE POLICY scheduled_reports_isolation ON scheduled_reports FOR ALL USING (hotel_id = NULLIF(current_setting('app.current_hotel_id', true), '')::UUID);
CREATE POLICY rms_events_isolation ON rms_events FOR ALL USING (hotel_id = NULLIF(current_setting('app.current_hotel_id', true), '')::UUID);
CREATE POLICY inventory_allocations_isolation ON inventory_allocations FOR ALL USING (hotel_id = NULLIF(current_setting('app.current_hotel_id', true), '')::UUID);
