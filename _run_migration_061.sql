CREATE TABLE IF NOT EXISTS competitor_profiles (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    hotel_id UUID NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
    competitor_name VARCHAR(255) NOT NULL,
    property_type VARCHAR(50),
    star_rating DECIMAL(2,1),
    room_count INTEGER,
    average_rating DECIMAL(2,1),
    location VARCHAR(255),
    amenities TEXT[],
    target_segment VARCHAR(50),
    pricing_strategy VARCHAR(50),
    metadata JSONB DEFAULT '{}',
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    UNIQUE(hotel_id, competitor_name)
);

CREATE TABLE IF NOT EXISTS competitor_room_categories (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    competitor_profile_id UUID NOT NULL REFERENCES competitor_profiles(id) ON DELETE CASCADE,
    category_name VARCHAR(255) NOT NULL,
    comparable_room_type_id UUID REFERENCES room_types(id) ON DELETE SET NULL,
    base_price DECIMAL(10,2) NOT NULL,
    currency VARCHAR(3) NOT NULL DEFAULT 'INR',
    amenities TEXT[],
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE TABLE IF NOT EXISTS pickup_analysis (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    hotel_id UUID NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
    date DATE NOT NULL,
    rooms_picked_up INTEGER NOT NULL DEFAULT 0,
    total_bookings INTEGER NOT NULL DEFAULT 0,
    pickup_rate DECIMAL(5,2) NOT NULL DEFAULT 0,
    pace_vs_last_year DECIMAL(5,2),
    pace_vs_last_month DECIMAL(5,2),
    pace_vs_forecast DECIMAL(5,2),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    UNIQUE(hotel_id, date)
);

CREATE TABLE IF NOT EXISTS demand_factors (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    hotel_id UUID NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
    factor_type VARCHAR(50) NOT NULL CHECK (factor_type IN ('event', 'holiday', 'festival', 'weather', 'seasonal', 'economic', 'competitive', 'other')),
    name VARCHAR(255) NOT NULL,
    description TEXT,
    start_date DATE NOT NULL,
    end_date DATE NOT NULL,
    impact_multiplier DECIMAL(3,2) NOT NULL DEFAULT 1.00,
    is_recurring BOOLEAN NOT NULL DEFAULT false,
    metadata JSONB DEFAULT '{}',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    UNIQUE(hotel_id, name, start_date)
);

CREATE TABLE IF NOT EXISTS pricing_rule_schedules (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    hotel_id UUID NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
    rule_id UUID NOT NULL REFERENCES dynamic_pricing_rules(id) ON DELETE CASCADE,
    day_of_week INTEGER CHECK (day_of_week BETWEEN 0 AND 6),
    time_start TIME,
    time_end TIME,
    channel VARCHAR(50) CHECK (channel IN ('website', 'whatsapp', 'staff', 'walk_in', 'phone_call', 'ota')),
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    UNIQUE(rule_id, day_of_week, channel)
);

CREATE TABLE IF NOT EXISTS revenue_advisor_recommendations (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    hotel_id UUID NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
    recommendation_type VARCHAR(50) NOT NULL CHECK (recommendation_type IN ('pricing', 'occupancy', 'revenue', 'inventory', 'channel', 'promotion', 'cost')),
    title VARCHAR(255) NOT NULL,
    description TEXT,
    priority VARCHAR(20) NOT NULL DEFAULT 'medium' CHECK (priority IN ('critical', 'high', 'medium', 'low')),
    expected_impact DECIMAL(5,2),
    impact_type VARCHAR(20) NOT NULL DEFAULT 'revenue' CHECK (impact_type IN ('revenue', 'occupancy', 'adr', 'profit', 'efficiency')),
    insights JSONB DEFAULT '{}',
    ai_confidence DECIMAL(5,2),
    status VARCHAR(20) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'dismissed', 'implemented', 'expired')),
    implemented_at TIMESTAMP WITH TIME ZONE,
    dismissed_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE TABLE IF NOT EXISTS revenue_reports (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    hotel_id UUID NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
    report_type VARCHAR(50) NOT NULL CHECK (report_type IN ('revenue', 'occupancy', 'adr', 'revpar', 'pickup', 'forecast', 'channel_revenue', 'competitor_comparison', 'dynamic_pricing', 'ai_recommendations', 'kpi_summary')),
    report_format VARCHAR(10) NOT NULL DEFAULT 'csv' CHECK (report_format IN ('csv', 'xlsx', 'pdf')),
    date_from DATE NOT NULL,
    date_to DATE NOT NULL,
    data JSONB NOT NULL DEFAULT '[]',
    csv_content TEXT,
    created_by UUID,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE TABLE IF NOT EXISTS scheduled_reports (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    hotel_id UUID NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
    report_type VARCHAR(50) NOT NULL,
    report_format VARCHAR(10) NOT NULL DEFAULT 'csv',
    frequency VARCHAR(20) NOT NULL CHECK (frequency IN ('daily', 'weekly', 'monthly', 'quarterly')),
    recipients TEXT[] NOT NULL DEFAULT '{}',
    is_active BOOLEAN NOT NULL DEFAULT true,
    last_sent_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE TABLE IF NOT EXISTS rms_events (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    hotel_id UUID NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
    event_type VARCHAR(50) NOT NULL,
    event_name VARCHAR(255) NOT NULL,
    payload JSONB NOT NULL DEFAULT '{}',
    severity VARCHAR(20) NOT NULL DEFAULT 'info' CHECK (severity IN ('info', 'warning', 'error', 'critical')),
    source VARCHAR(50) NOT NULL DEFAULT 'system',
    is_read BOOLEAN NOT NULL DEFAULT false,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE TABLE IF NOT EXISTS inventory_allocations (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    hotel_id UUID NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
    room_type_id UUID NOT NULL REFERENCES room_types(id) ON DELETE CASCADE,
    date DATE NOT NULL,
    total_inventory INTEGER NOT NULL DEFAULT 0,
    booked INTEGER NOT NULL DEFAULT 0,
    available INTEGER NOT NULL DEFAULT 0,
    out_of_order INTEGER NOT NULL DEFAULT 0,
    blocked INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    UNIQUE(hotel_id, room_type_id, date)
);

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

DROP POLICY IF EXISTS competitor_profiles_isolation ON competitor_profiles;
CREATE POLICY competitor_profiles_isolation ON competitor_profiles FOR ALL USING (hotel_id = NULLIF(current_setting('app.current_hotel_id', true), '')::UUID);
DROP POLICY IF EXISTS competitor_room_categories_isolation ON competitor_room_categories;
CREATE POLICY competitor_room_categories_isolation ON competitor_room_categories FOR ALL USING (hotel_id = NULLIF(current_setting('app.current_hotel_id', true), '')::UUID);
DROP POLICY IF EXISTS pickup_analysis_isolation ON pickup_analysis;
CREATE POLICY pickup_analysis_isolation ON pickup_analysis FOR ALL USING (hotel_id = NULLIF(current_setting('app.current_hotel_id', true), '')::UUID);
DROP POLICY IF EXISTS demand_factors_isolation ON demand_factors;
CREATE POLICY demand_factors_isolation ON demand_factors FOR ALL USING (hotel_id = NULLIF(current_setting('app.current_hotel_id', true), '')::UUID);
DROP POLICY IF EXISTS pricing_rule_schedules_isolation ON pricing_rule_schedules;
CREATE POLICY pricing_rule_schedules_isolation ON pricing_rule_schedules FOR ALL USING (hotel_id = NULLIF(current_setting('app.current_hotel_id', true), '')::UUID);
DROP POLICY IF EXISTS revenue_advisor_recommendations_isolation ON revenue_advisor_recommendations;
CREATE POLICY revenue_advisor_recommendations_isolation ON revenue_advisor_recommendations FOR ALL USING (hotel_id = NULLIF(current_setting('app.current_hotel_id', true), '')::UUID);
DROP POLICY IF EXISTS revenue_reports_isolation ON revenue_reports;
CREATE POLICY revenue_reports_isolation ON revenue_reports FOR ALL USING (hotel_id = NULLIF(current_setting('app.current_hotel_id', true), '')::UUID);
DROP POLICY IF EXISTS scheduled_reports_isolation ON scheduled_reports;
CREATE POLICY scheduled_reports_isolation ON scheduled_reports FOR ALL USING (hotel_id = NULLIF(current_setting('app.current_hotel_id', true), '')::UUID);
DROP POLICY IF EXISTS rms_events_isolation ON rms_events;
CREATE POLICY rms_events_isolation ON rms_events FOR ALL USING (hotel_id = NULLIF(current_setting('app.current_hotel_id', true), '')::UUID);
DROP POLICY IF EXISTS inventory_allocations_isolation ON inventory_allocations;
CREATE POLICY inventory_allocations_isolation ON inventory_allocations FOR ALL USING (hotel_id = NULLIF(current_setting('app.current_hotel_id', true), '')::UUID);

CREATE INDEX IF NOT EXISTS idx_competitor_profiles_hotel ON competitor_profiles(hotel_id);
CREATE INDEX IF NOT EXISTS idx_pickup_analysis_hotel_date ON pickup_analysis(hotel_id, date);
CREATE INDEX IF NOT EXISTS idx_demand_factors_hotel_date ON demand_factors(hotel_id, start_date);
CREATE INDEX IF NOT EXISTS idx_pricing_rule_schedules_rule ON pricing_rule_schedules(rule_id);
CREATE INDEX IF NOT EXISTS idx_revenue_advisor_recommendations_hotel ON revenue_advisor_recommendations(hotel_id, status);
CREATE INDEX IF NOT EXISTS idx_revenue_reports_hotel_type ON revenue_reports(hotel_id, report_type);
CREATE INDEX IF NOT EXISTS idx_rms_events_hotel_created ON rms_events(hotel_id, created_at);
CREATE INDEX IF NOT EXISTS idx_inventory_allocations_hotel_date ON inventory_allocations(hotel_id, room_type_id, date);
