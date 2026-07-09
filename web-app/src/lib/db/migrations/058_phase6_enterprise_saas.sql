-- Phase 6-8: Enterprise SaaS Platform Expansion

-- ============================================
-- 6I: Support Center / Ticketing System
-- ============================================
CREATE TABLE IF NOT EXISTS support_tickets (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    hotel_id UUID NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
    subject VARCHAR(255) NOT NULL,
    description TEXT NOT NULL,
    category VARCHAR(50) NOT NULL DEFAULT 'general' CHECK (category IN ('general','billing','technical','feature','account','other')),
    priority VARCHAR(20) NOT NULL DEFAULT 'medium' CHECK (priority IN ('low','medium','high','urgent','critical')),
    status VARCHAR(30) NOT NULL DEFAULT 'open' CHECK (status IN ('open','assigned','in_progress','waiting','resolved','closed','escalated')),
    assigned_to UUID REFERENCES users(id) ON DELETE SET NULL,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    source VARCHAR(30) DEFAULT 'portal' CHECK (source IN ('portal','email','whatsapp','api','system')),
    internal_notes TEXT,
    resolution_notes TEXT,
    sla_deadline TIMESTAMP WITH TIME ZONE,
    escalated_at TIMESTAMP WITH TIME ZONE,
    resolved_at TIMESTAMP WITH TIME ZONE,
    metadata JSONB DEFAULT '{}'::jsonb,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE TABLE IF NOT EXISTS support_ticket_messages (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    ticket_id UUID NOT NULL REFERENCES support_tickets(id) ON DELETE CASCADE,
    user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    message TEXT NOT NULL,
    is_internal BOOLEAN NOT NULL DEFAULT FALSE,
    attachment_urls JSONB DEFAULT '[]'::jsonb,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE TABLE IF NOT EXISTS support_ticket_attachments (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    ticket_id UUID NOT NULL REFERENCES support_tickets(id) ON DELETE CASCADE,
    file_name VARCHAR(255) NOT NULL,
    file_type VARCHAR(100) NOT NULL,
    file_size INTEGER NOT NULL,
    file_url TEXT NOT NULL,
    uploaded_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
);

-- ============================================
-- 6J: Broadcast / Announcements
-- ============================================
CREATE TABLE IF NOT EXISTS broadcasts (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    title VARCHAR(255) NOT NULL,
    message TEXT NOT NULL,
    type VARCHAR(30) NOT NULL CHECK (type IN ('info','warning','critical','maintenance','update','promotion')),
    channels JSONB NOT NULL DEFAULT '["dashboard"]'::jsonb CHECK (channels <@ '["email","whatsapp","dashboard","push"]'::jsonb),
    target_filter JSONB DEFAULT '{}'::jsonb,
    scheduled_at TIMESTAMP WITH TIME ZONE,
    sent_at TIMESTAMP WITH TIME ZONE,
    status VARCHAR(20) NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','scheduled','sending','sent','cancelled','failed')),
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    metadata JSONB DEFAULT '{}'::jsonb,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE TABLE IF NOT EXISTS broadcast_recipients (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    broadcast_id UUID NOT NULL REFERENCES broadcasts(id) ON DELETE CASCADE,
    hotel_id UUID NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
    delivered_at TIMESTAMP WITH TIME ZONE,
    read_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT unique_broadcast_recipient UNIQUE (broadcast_id, hotel_id)
);

-- ============================================
-- 6K: Feature Flags
-- ============================================
CREATE TABLE IF NOT EXISTS feature_flags (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    key VARCHAR(100) UNIQUE NOT NULL,
    name VARCHAR(255) NOT NULL,
    description TEXT,
    category VARCHAR(50) NOT NULL DEFAULT 'general' CHECK (category IN ('general','ai','crm','payments','ota','whatsapp','campaigns','revenue','integration')),
    is_global BOOLEAN NOT NULL DEFAULT TRUE,
    default_enabled BOOLEAN NOT NULL DEFAULT FALSE,
    requires_plan VARCHAR(50),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE TABLE IF NOT EXISTS hotel_feature_overrides (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    hotel_id UUID NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
    feature_key VARCHAR(100) NOT NULL REFERENCES feature_flags(key) ON DELETE CASCADE,
    enabled BOOLEAN NOT NULL,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT unique_hotel_feature UNIQUE (hotel_id, feature_key)
);

-- ============================================
-- 6O: Alerts & Notifications
-- ============================================
CREATE TABLE IF NOT EXISTS platform_alerts (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    title VARCHAR(255) NOT NULL,
    message TEXT,
    severity VARCHAR(20) NOT NULL CHECK (severity IN ('info','warning','error','critical')),
    category VARCHAR(50) NOT NULL CHECK (category IN ('payment','worker','database','ai','whatsapp','ota','storage','security','system')),
    source VARCHAR(100),
    acknowledged BOOLEAN NOT NULL DEFAULT FALSE,
    acknowledged_by UUID REFERENCES users(id) ON DELETE SET NULL,
    acknowledged_at TIMESTAMP WITH TIME ZONE,
    resolved BOOLEAN NOT NULL DEFAULT FALSE,
    resolved_at TIMESTAMP WITH TIME ZONE,
    metadata JSONB DEFAULT '{}'::jsonb,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
);

-- ============================================
-- Phase 7: Enterprise Billing Enhancements
-- ============================================
CREATE TABLE IF NOT EXISTS coupon_definitions (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    code VARCHAR(50) UNIQUE NOT NULL,
    description TEXT,
    discount_type VARCHAR(20) NOT NULL CHECK (discount_type IN ('fixed','percentage')),
    discount_value DECIMAL(10,2) NOT NULL,
    max_uses INTEGER DEFAULT 0,
    used_count INTEGER NOT NULL DEFAULT 0,
    max_uses_per_hotel INTEGER DEFAULT 1,
    applicable_plans JSONB DEFAULT '[]'::jsonb,
    min_plan_amount DECIMAL(10,2) DEFAULT 0,
    valid_from TIMESTAMP WITH TIME ZONE NOT NULL,
    valid_until TIMESTAMP WITH TIME ZONE NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE TABLE IF NOT EXISTS usage_records (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    hotel_id UUID NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
    billing_period_start DATE NOT NULL,
    billing_period_end DATE NOT NULL,
    category VARCHAR(30) NOT NULL CHECK (category IN ('ai_tokens','whatsapp','storage','api_calls','ota','sms','email')),
    usage_amount DECIMAL(15,2) NOT NULL DEFAULT 0,
    unit VARCHAR(50) NOT NULL,
    rate DECIMAL(10,4) NOT NULL DEFAULT 0,
    total_cost DECIMAL(12,2) NOT NULL DEFAULT 0,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE TABLE IF NOT EXISTS billing_notifications (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    hotel_id UUID NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
    notification_type VARCHAR(30) NOT NULL CHECK (notification_type IN ('renewal_reminder','payment_failure','payment_receipt','invoice_ready','suspension_warning','credit_note','expiring_card')),
    channel VARCHAR(20) NOT NULL CHECK (channel IN ('email','whatsapp','dashboard','sms')),
    title VARCHAR(255) NOT NULL,
    message TEXT,
    sent_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    delivered BOOLEAN NOT NULL DEFAULT FALSE,
    read_at TIMESTAMP WITH TIME ZONE
);

-- ============================================
-- Phase 8: Enterprise CRM Platform
-- ============================================
CREATE TABLE IF NOT EXISTS loyalty_tiers (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    hotel_id UUID NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
    name VARCHAR(100) NOT NULL,
    tier_level INTEGER NOT NULL DEFAULT 1,
    min_points INTEGER NOT NULL DEFAULT 0,
    min_stays INTEGER DEFAULT 0,
    min_spend DECIMAL(12,2) DEFAULT 0,
    benefits JSONB DEFAULT '{}'::jsonb,
    multiplier DECIMAL(4,2) NOT NULL DEFAULT 1.00,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT unique_hotel_tier_name UNIQUE (hotel_id, name)
);

CREATE TABLE IF NOT EXISTS loyalty_points (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    hotel_id UUID NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
    guest_id UUID NOT NULL REFERENCES guests(id) ON DELETE CASCADE,
    points_balance INTEGER NOT NULL DEFAULT 0,
    lifetime_points INTEGER NOT NULL DEFAULT 0,
    current_tier_id UUID REFERENCES loyalty_tiers(id) ON DELETE SET NULL,
    enrolled_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT unique_hotel_guest_loyalty UNIQUE (hotel_id, guest_id)
);

CREATE TABLE IF NOT EXISTS loyalty_transactions (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    hotel_id UUID NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
    guest_id UUID NOT NULL REFERENCES guests(id) ON DELETE CASCADE,
    points INTEGER NOT NULL,
    transaction_type VARCHAR(30) NOT NULL CHECK (transaction_type IN ('earn','redeem','expire','adjust','bonus','referral')),
    reference_type VARCHAR(50),
    reference_id UUID,
    description TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE TABLE IF NOT EXISTS guest_segments (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    hotel_id UUID NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
    name VARCHAR(100) NOT NULL,
    description TEXT,
    criteria JSONB DEFAULT '{}'::jsonb,
    is_dynamic BOOLEAN NOT NULL DEFAULT TRUE,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT unique_hotel_segment UNIQUE (hotel_id, name)
);

CREATE TABLE IF NOT EXISTS guest_segment_members (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    segment_id UUID NOT NULL REFERENCES guest_segments(id) ON DELETE CASCADE,
    guest_id UUID NOT NULL REFERENCES guests(id) ON DELETE CASCADE,
    hotel_id UUID NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT unique_segment_member UNIQUE (segment_id, guest_id)
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_support_tickets_hotel ON support_tickets(hotel_id);
CREATE INDEX IF NOT EXISTS idx_support_tickets_status ON support_tickets(status);
CREATE INDEX IF NOT EXISTS idx_support_tickets_priority ON support_tickets(priority);
CREATE INDEX IF NOT EXISTS idx_support_tickets_assigned ON support_tickets(assigned_to);
CREATE INDEX IF NOT EXISTS idx_support_ticket_messages_ticket ON support_ticket_messages(ticket_id);
CREATE INDEX IF NOT EXISTS idx_broadcasts_status ON broadcasts(status);
CREATE INDEX IF NOT EXISTS idx_broadcasts_scheduled ON broadcasts(scheduled_at);
CREATE INDEX IF NOT EXISTS idx_broadcast_recipients_broadcast ON broadcast_recipients(broadcast_id);
CREATE INDEX IF NOT EXISTS idx_broadcast_recipients_hotel ON broadcast_recipients(hotel_id);
CREATE INDEX IF NOT EXISTS idx_feature_flags_category ON feature_flags(category);
CREATE INDEX IF NOT EXISTS idx_hotel_feature_overrides_hotel ON hotel_feature_overrides(hotel_id);
CREATE INDEX IF NOT EXISTS idx_hotel_feature_overrides_feature ON hotel_feature_overrides(feature_key);
CREATE INDEX IF NOT EXISTS idx_platform_alerts_severity ON platform_alerts(severity);
CREATE INDEX IF NOT EXISTS idx_platform_alerts_category ON platform_alerts(category);
CREATE INDEX IF NOT EXISTS idx_platform_alerts_created ON platform_alerts(created_at);
CREATE INDEX IF NOT EXISTS idx_coupon_definitions_code ON coupon_definitions(code);
CREATE INDEX IF NOT EXISTS idx_coupon_definitions_active ON coupon_definitions(is_active);
CREATE INDEX IF NOT EXISTS idx_usage_records_hotel ON usage_records(hotel_id);
CREATE INDEX IF NOT EXISTS idx_usage_records_period ON usage_records(billing_period_start, billing_period_end);
CREATE INDEX IF NOT EXISTS idx_billing_notifications_hotel ON billing_notifications(hotel_id);
CREATE INDEX IF NOT EXISTS idx_loyalty_points_guest ON loyalty_points(guest_id);
CREATE INDEX IF NOT EXISTS idx_loyalty_transactions_guest ON loyalty_transactions(guest_id);
CREATE INDEX IF NOT EXISTS idx_loyalty_transactions_type ON loyalty_transactions(transaction_type);
CREATE INDEX IF NOT EXISTS idx_guest_segments_hotel ON guest_segments(hotel_id);
CREATE INDEX IF NOT EXISTS idx_guest_segment_members_segment ON guest_segment_members(segment_id);
CREATE INDEX IF NOT EXISTS idx_guest_segment_members_guest ON guest_segment_members(guest_id);

-- RLS Policies
ALTER TABLE support_tickets ENABLE ROW LEVEL SECURITY;
ALTER TABLE support_ticket_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE support_ticket_attachments ENABLE ROW LEVEL SECURITY;
ALTER TABLE broadcasts ENABLE ROW LEVEL SECURITY;
ALTER TABLE broadcast_recipients ENABLE ROW LEVEL SECURITY;
ALTER TABLE feature_flags ENABLE ROW LEVEL SECURITY;
ALTER TABLE hotel_feature_overrides ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform_alerts ENABLE ROW LEVEL SECURITY;
ALTER TABLE coupon_definitions ENABLE ROW LEVEL SECURITY;
ALTER TABLE usage_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE billing_notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE loyalty_tiers ENABLE ROW LEVEL SECURITY;
ALTER TABLE loyalty_points ENABLE ROW LEVEL SECURITY;
ALTER TABLE loyalty_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE guest_segments ENABLE ROW LEVEL SECURITY;
ALTER TABLE guest_segment_members ENABLE ROW LEVEL SECURITY;

-- RLS Policies for tenant isolation
CREATE POLICY support_tickets_isolation ON support_tickets FOR ALL USING (hotel_id = NULLIF(current_setting('app.current_hotel_id', true), '')::UUID);
CREATE POLICY usage_records_isolation ON usage_records FOR ALL USING (hotel_id = NULLIF(current_setting('app.current_hotel_id', true), '')::UUID);
CREATE POLICY billing_notifications_isolation ON billing_notifications FOR ALL USING (hotel_id = NULLIF(current_setting('app.current_hotel_id', true), '')::UUID);
CREATE POLICY loyalty_tiers_isolation ON loyalty_tiers FOR ALL USING (hotel_id = NULLIF(current_setting('app.current_hotel_id', true), '')::UUID);
CREATE POLICY loyalty_points_isolation ON loyalty_points FOR ALL USING (hotel_id = NULLIF(current_setting('app.current_hotel_id', true), '')::UUID);
CREATE POLICY loyalty_transactions_isolation ON loyalty_transactions FOR ALL USING (hotel_id = NULLIF(current_setting('app.current_hotel_id', true), '')::UUID);
CREATE POLICY guest_segments_isolation ON guest_segments FOR ALL USING (hotel_id = NULLIF(current_setting('app.current_hotel_id', true), '')::UUID);
CREATE POLICY guest_segment_members_isolation ON guest_segment_members FOR ALL USING (hotel_id = NULLIF(current_setting('app.current_hotel_id', true), '')::UUID);
CREATE POLICY coupon_definitions_isolation ON coupon_definitions FOR ALL USING (true); -- Super Admin only
CREATE POLICY feature_flags_isolation ON feature_flags FOR ALL USING (true); -- Super Admin only
CREATE POLICY platform_alerts_isolation ON platform_alerts FOR ALL USING (true); -- Super Admin only
CREATE POLICY broadcasts_isolation ON broadcasts FOR ALL USING (true); -- Super Admin only
CREATE POLICY broadcast_recipients_isolation ON broadcast_recipients FOR ALL USING (true); -- Super Admin only
