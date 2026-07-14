-- Phase 9: Enterprise White Label SaaS Platform
-- ============================================

-- ============================================
-- 9A: White Label Core — Agencies & Tenants
-- ============================================

CREATE TABLE IF NOT EXISTS agencies (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name VARCHAR(255) NOT NULL,
    slug VARCHAR(100) UNIQUE NOT NULL,
    legal_name VARCHAR(255),
    registration_number VARCHAR(100),
    tax_id VARCHAR(100),
    email VARCHAR(255) UNIQUE NOT NULL,
    phone VARCHAR(50),
    website VARCHAR(255),
    address TEXT,
    city VARCHAR(100),
    state VARCHAR(100),
    country VARCHAR(100),
    postal_code VARCHAR(20),
    region VARCHAR(50) DEFAULT 'us' CHECK (region IN ('us', 'eu', 'uk', 'in', 'ae', 'sg', 'au')),
    status VARCHAR(30) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended', 'archived', 'pending')),
    subscription_tier VARCHAR(50) NOT NULL DEFAULT 'starter' CHECK (subscription_tier IN ('starter', 'growth', 'enterprise', 'custom')),
    max_hotels INTEGER NOT NULL DEFAULT 5,
    max_staff INTEGER NOT NULL DEFAULT 25,
    white_label_enabled BOOLEAN NOT NULL DEFAULT FALSE,
    custom_domain_enabled BOOLEAN NOT NULL DEFAULT FALSE,
    api_access_enabled BOOLEAN NOT NULL DEFAULT FALSE,
    marketplace_enabled BOOLEAN NOT NULL DEFAULT FALSE,
    metadata JSONB DEFAULT '{}'::jsonb,
    settings JSONB DEFAULT '{}'::jsonb,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE TABLE IF NOT EXISTS agency_domains (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    agency_id UUID NOT NULL REFERENCES agencies(id) ON DELETE CASCADE,
    domain VARCHAR(255) NOT NULL,
    type VARCHAR(20) NOT NULL CHECK (type IN ('primary', 'wildcard', 'custom')),
    verified BOOLEAN NOT NULL DEFAULT FALSE,
    verification_token VARCHAR(255),
    ssl_enabled BOOLEAN NOT NULL DEFAULT FALSE,
    ssl_provisioned_at TIMESTAMP WITH TIME ZONE,
    ssl_expires_at TIMESTAMP WITH TIME ZONE,
    dns_records JSONB DEFAULT '[]'::jsonb,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT unique_agency_domain UNIQUE (agency_id, domain)
);

CREATE TABLE IF NOT EXISTS agency_team (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    agency_id UUID NOT NULL REFERENCES agencies(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role VARCHAR(50) NOT NULL CHECK (role IN ('owner', 'admin', 'manager', 'staff', 'billing', 'support')),
    permissions JSONB DEFAULT '[]'::jsonb,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    invited_at TIMESTAMP WITH TIME ZONE,
    joined_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT unique_agency_team UNIQUE (agency_id, user_id)
);

CREATE TABLE IF NOT EXISTS agency_api_keys (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    agency_id UUID NOT NULL REFERENCES agencies(id) ON DELETE CASCADE,
    name VARCHAR(255) NOT NULL,
    key_hash VARCHAR(255) NOT NULL,
    key_prefix VARCHAR(20) NOT NULL,
    scopes JSONB DEFAULT '[]'::jsonb,
    permissions JSONB DEFAULT '[]'::jsonb,
    rate_limit INTEGER DEFAULT 1000,
    last_used_at TIMESTAMP WITH TIME ZONE,
    expires_at TIMESTAMP WITH TIME ZONE,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE TABLE IF NOT EXISTS agency_audit_logs (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    agency_id UUID NOT NULL REFERENCES agencies(id) ON DELETE CASCADE,
    actor_id UUID REFERENCES users(id) ON DELETE SET NULL,
    action VARCHAR(100) NOT NULL,
    resource_type VARCHAR(100) NOT NULL,
    resource_id UUID,
    details JSONB DEFAULT '{}'::jsonb,
    ip_address VARCHAR(45),
    user_agent TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_agency_audit_logs_agency ON agency_audit_logs(agency_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_agency_audit_logs_action ON agency_audit_logs(action);
CREATE INDEX IF NOT EXISTS idx_agency_audit_logs_actor ON agency_audit_logs(actor_id);

-- ============================================
-- 9B: Agency Billing & Analytics
-- ============================================

CREATE TABLE IF NOT EXISTS agency_billing_plans (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    agency_id UUID NOT NULL REFERENCES agencies(id) ON DELETE CASCADE,
    plan_name VARCHAR(255) NOT NULL,
    plan_code VARCHAR(50) NOT NULL,
    billing_cycle VARCHAR(20) NOT NULL CHECK (billing_cycle IN ('monthly', 'annual', 'quarterly')),
    base_price DECIMAL(12,2) NOT NULL DEFAULT 0,
    currency VARCHAR(3) NOT NULL DEFAULT 'USD',
    max_hotels INTEGER NOT NULL DEFAULT 5,
    max_staff INTEGER NOT NULL DEFAULT 25,
    features JSONB DEFAULT '{}'::jsonb,
    metadata JSONB DEFAULT '{}'::jsonb,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE TABLE IF NOT EXISTS agency_subscriptions (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    agency_id UUID NOT NULL REFERENCES agencies(id) ON DELETE CASCADE,
    plan_id UUID REFERENCES agency_billing_plans(id) ON DELETE SET NULL,
    status VARCHAR(30) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'past_due', 'canceled', 'expired', 'trialing')),
    current_period_start DATE NOT NULL,
    current_period_end DATE NOT NULL,
    trial_end DATE,
    canceled_at TIMESTAMP WITH TIME ZONE,
    auto_renew BOOLEAN NOT NULL DEFAULT TRUE,
    grace_period_end DATE,
    metadata JSONB DEFAULT '{}'::jsonb,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE TABLE IF NOT EXISTS agency_invoices (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    agency_id UUID NOT NULL REFERENCES agencies(id) ON DELETE CASCADE,
    subscription_id UUID REFERENCES agency_subscriptions(id) ON DELETE SET NULL,
    invoice_number VARCHAR(50) UNIQUE NOT NULL,
    status VARCHAR(30) NOT NULL DEFAULT 'pending' CHECK (status IN ('draft', 'pending', 'paid', 'overdue', 'cancelled', 'refunded')),
    currency VARCHAR(3) NOT NULL DEFAULT 'USD',
    subtotal DECIMAL(14,2) NOT NULL DEFAULT 0,
    tax_amount DECIMAL(14,2) NOT NULL DEFAULT 0,
    tax_rate DECIMAL(5,2) DEFAULT 0,
    discount_amount DECIMAL(14,2) NOT NULL DEFAULT 0,
    total_amount DECIMAL(14,2) NOT NULL DEFAULT 0,
    amount_paid DECIMAL(14,2) DEFAULT 0,
    due_date DATE,
    paid_at TIMESTAMP WITH TIME ZONE,
    line_items JSONB DEFAULT '[]'::jsonb,
    billing_address JSONB DEFAULT '{}'::jsonb,
    pdf_url TEXT,
    metadata JSONB DEFAULT '{}'::jsonb,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE TABLE IF NOT EXISTS agency_usage_records (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    agency_id UUID NOT NULL REFERENCES agencies(id) ON DELETE CASCADE,
    hotel_id UUID REFERENCES hotels(id) ON DELETE CASCADE,
    billing_period_start DATE NOT NULL,
    billing_period_end DATE NOT NULL,
    category VARCHAR(50) NOT NULL CHECK (category IN ('ai_tokens', 'whatsapp', 'storage', 'api_calls', 'seats', 'sms', 'email', 'ota')),
    usage_amount DECIMAL(15,2) NOT NULL DEFAULT 0,
    unit VARCHAR(50) NOT NULL,
    rate DECIMAL(10,4) NOT NULL DEFAULT 0,
    total_cost DECIMAL(14,2) NOT NULL DEFAULT 0,
    metadata JSONB DEFAULT '{}'::jsonb,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_agency_usage_agency ON agency_usage_records(agency_id, billing_period_start DESC);
CREATE INDEX IF NOT EXISTS idx_agency_usage_category ON agency_usage_records(agency_id, category);
CREATE INDEX IF NOT EXISTS idx_agency_invoices_agency ON agency_invoices(agency_id);
CREATE INDEX IF NOT EXISTS idx_agency_invoices_status ON agency_invoices(agency_id, status);
CREATE INDEX IF NOT EXISTS idx_agency_subscriptions_agency ON agency_subscriptions(agency_id);

-- ============================================
-- 9C: Hotel Provisioning
-- ============================================

CREATE TABLE IF NOT EXISTS provisioning_templates (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    agency_id UUID REFERENCES agencies(id) ON DELETE CASCADE,
    name VARCHAR(255) NOT NULL,
    description TEXT,
    category VARCHAR(50) NOT NULL CHECK (category IN ('budget', 'standard', 'luxury', 'resort', 'boutique', 'custom')),
    is_global BOOLEAN NOT NULL DEFAULT FALSE,
    config JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE TABLE IF NOT EXISTS provisioning_jobs (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    agency_id UUID REFERENCES agencies(id) ON DELETE CASCADE,
    hotel_id UUID REFERENCES hotels(id) ON DELETE CASCADE,
    template_id UUID REFERENCES provisioning_templates(id) ON DELETE SET NULL,
    status VARCHAR(30) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'running', 'completed', 'failed', 'rolled_back')),
    progress INTEGER NOT NULL DEFAULT 0 CHECK (progress >= 0 AND progress <= 100),
    error_message TEXT,
    started_at TIMESTAMP WITH TIME ZONE,
    completed_at TIMESTAMP WITH TIME ZONE,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    metadata JSONB DEFAULT '{}'::jsonb,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE TABLE IF NOT EXISTS provisioning_tasks (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    job_id UUID NOT NULL REFERENCES provisioning_jobs(id) ON DELETE CASCADE,
    task_name VARCHAR(100) NOT NULL,
    task_group VARCHAR(50) NOT NULL,
    status VARCHAR(30) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'running', 'completed', 'failed', 'skipped')),
    progress INTEGER DEFAULT 0,
    result JSONB DEFAULT '{}'::jsonb,
    error_message TEXT,
    started_at TIMESTAMP WITH TIME ZONE,
    completed_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_provisioning_jobs_agency ON provisioning_jobs(agency_id);
CREATE INDEX IF NOT EXISTS idx_provisioning_jobs_hotel ON provisioning_jobs(hotel_id);
CREATE INDEX IF NOT EXISTS idx_provisioning_jobs_status ON provisioning_jobs(status);
CREATE INDEX IF NOT EXISTS idx_provisioning_tasks_job ON provisioning_tasks(job_id);
CREATE INDEX IF NOT EXISTS idx_provisioning_tasks_group ON provisioning_tasks(job_id, task_group);

-- ============================================
-- 9D: Branding Engine
-- ============================================

CREATE TABLE IF NOT EXISTS brand_themes (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    hotel_id UUID REFERENCES hotels(id) ON DELETE CASCADE,
    agency_id UUID REFERENCES agencies(id) ON DELETE CASCADE,
    name VARCHAR(255) NOT NULL DEFAULT 'Default',
    is_default BOOLEAN NOT NULL DEFAULT FALSE,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    colors JSONB NOT NULL DEFAULT '{
        "primary": "#2563eb",
        "secondary": "#64748b",
        "accent": "#f59e0b",
        "background": "#ffffff",
        "surface": "#f8fafc",
        "text": "#0f172a",
        "text_secondary": "#475569",
        "success": "#22c55e",
        "warning": "#eab308",
        "error": "#ef4444",
        "info": "#3b82f6"
    }'::jsonb,
    typography JSONB NOT NULL DEFAULT '{
        "font_family": "Inter",
        "heading_font": "Inter",
        "base_size": "16px",
        "heading_weight": "700"
    }'::jsonb,
    sidebar JSONB DEFAULT '{
        "collapsed": false,
        "position": "left",
        "variant": "default"
    }'::jsonb,
    dashboard JSONB DEFAULT '{
        "layout": "default",
        "widgets": []
    }'::jsonb,
    loading_screen JSONB DEFAULT '{
        "type": "spinner",
        "message": "Loading..."
    }'::jsonb,
    custom_css TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE TABLE IF NOT EXISTS brand_assets (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    hotel_id UUID REFERENCES hotels(id) ON DELETE CASCADE,
    agency_id UUID REFERENCES agencies(id) ON DELETE CASCADE,
    asset_type VARCHAR(50) NOT NULL CHECK (asset_type IN ('logo', 'favicon', 'og_image', 'login_bg', 'email_header', 'pdf_header', 'pdf_footer', 'whatsapp_logo', 'app_icon', 'splash_screen')),
    file_url TEXT NOT NULL,
    file_type VARCHAR(50) NOT NULL,
    file_size INTEGER,
    width INTEGER,
    height INTEGER,
    alt_text VARCHAR(255),
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE TABLE IF NOT EXISTS brand_email_templates (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    hotel_id UUID REFERENCES hotels(id) ON DELETE CASCADE,
    agency_id UUID REFERENCES agencies(id) ON DELETE CASCADE,
    template_name VARCHAR(100) NOT NULL,
    template_type VARCHAR(50) NOT NULL CHECK (template_type IN ('welcome', 'booking_confirmation', 'invoice', 'reminder', 'promotional', 'otp', 'reset_password', 'newsletter', 'feedback', 'custom')),
    subject TEXT NOT NULL,
    body_html TEXT NOT NULL,
    body_text TEXT,
    variables JSONB DEFAULT '[]'::jsonb,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE TABLE IF NOT EXISTS brand_whatsapp_templates (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    hotel_id UUID REFERENCES hotels(id) ON DELETE CASCADE,
    agency_id UUID REFERENCES agencies(id) ON DELETE CASCADE,
    template_name VARCHAR(100) NOT NULL,
    template_type VARCHAR(50) NOT NULL CHECK (template_type IN ('welcome', 'booking_confirmation', 'reminder', 'promotional', 'otp', 'feedback', 'notification', 'custom')),
    body TEXT NOT NULL,
    header JSONB DEFAULT '{}'::jsonb,
    footer TEXT,
    buttons JSONB DEFAULT '[]'::jsonb,
    variables JSONB DEFAULT '[]'::jsonb,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE TABLE IF NOT EXISTS brand_invoice_templates (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    hotel_id UUID REFERENCES hotels(id) ON DELETE CASCADE,
    agency_id UUID REFERENCES agencies(id) ON DELETE CASCADE,
    template_name VARCHAR(100) NOT NULL DEFAULT 'Default',
    layout JSONB NOT NULL DEFAULT '{
        "show_logo": true,
        "show_address": true,
        "show_tax": true,
        "show_discount": true,
        "show_payment_terms": true,
        "color_scheme": "primary"
    }'::jsonb,
    header_text TEXT,
    footer_text TEXT,
    payment_terms TEXT,
    is_default BOOLEAN NOT NULL DEFAULT FALSE,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE TABLE IF NOT EXISTS brand_qr_codes (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    hotel_id UUID REFERENCES hotels(id) ON DELETE CASCADE,
    agency_id UUID REFERENCES agencies(id) ON DELETE CASCADE,
    name VARCHAR(255) NOT NULL,
    type VARCHAR(50) NOT NULL CHECK (type IN ('menu', 'wifi', 'feedback', 'booking', 'payment', 'contact', 'review', 'custom')),
    destination_url TEXT NOT NULL,
    foreground_color VARCHAR(7) DEFAULT '#000000',
    background_color VARCHAR(7) DEFAULT '#ffffff',
    logo_overlay BOOLEAN DEFAULT TRUE,
    size INTEGER DEFAULT 300,
    generated_url TEXT,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
);

-- ============================================
-- 9E: Custom Domains
-- ============================================

CREATE TABLE IF NOT EXISTS custom_domains (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    hotel_id UUID REFERENCES hotels(id) ON DELETE CASCADE,
    agency_id UUID REFERENCES agencies(id) ON DELETE CASCADE,
    domain VARCHAR(255) NOT NULL,
    domain_type VARCHAR(30) NOT NULL CHECK (domain_type IN ('primary', 'wildcard', 'subdomain', 'redirect')),
    subdomain_prefix VARCHAR(100),
    target_url TEXT,
    redirect_type VARCHAR(10) DEFAULT 'permanent' CHECK (redirect_type IN ('permanent', 'temporary')),
    verification_status VARCHAR(30) NOT NULL DEFAULT 'pending' CHECK (verification_status IN ('pending', 'verified', 'failed', 'expired')),
    verification_method VARCHAR(30) CHECK (verification_method IN ('dns_txt', 'dns_cname', 'file', 'email')),
    verification_token VARCHAR(255),
    dns_records JSONB DEFAULT '[]'::jsonb,
    ssl_status VARCHAR(30) NOT NULL DEFAULT 'pending' CHECK (ssl_status IN ('pending', 'provisioning', 'active', 'expired', 'failed')),
    ssl_provider VARCHAR(50) DEFAULT 'letsencrypt',
    ssl_certificate_arn TEXT,
    ssl_provisioned_at TIMESTAMP WITH TIME ZONE,
    ssl_expires_at TIMESTAMP WITH TIME ZONE,
    auto_renew_ssl BOOLEAN NOT NULL DEFAULT TRUE,
    is_primary BOOLEAN NOT NULL DEFAULT FALSE,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    health_status VARCHAR(30) DEFAULT 'unknown' CHECK (health_status IN ('healthy', 'degraded', 'down', 'unknown')),
    last_health_check_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT unique_domain UNIQUE (domain)
);

CREATE INDEX IF NOT EXISTS idx_custom_domains_hotel ON custom_domains(hotel_id);
CREATE INDEX IF NOT EXISTS idx_custom_domains_agency ON custom_domains(agency_id);
CREATE INDEX IF NOT EXISTS idx_custom_domains_verification ON custom_domains(verification_status);
CREATE INDEX IF NOT EXISTS idx_custom_domains_ssl ON custom_domains(ssl_status);
CREATE INDEX IF NOT EXISTS idx_custom_domains_health ON custom_domains(health_status);

-- ============================================
-- 9F: Regional Infrastructure
-- ============================================

CREATE TABLE IF NOT EXISTS regions (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    code VARCHAR(10) UNIQUE NOT NULL,
    name VARCHAR(100) NOT NULL,
    description TEXT,
    flag VARCHAR(10),
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    sort_order INTEGER DEFAULT 0,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
);

INSERT INTO regions (code, name, description, flag, sort_order) VALUES
    ('us', 'United States', 'North America Region', '🇺🇸', 1),
    ('eu', 'Europe', 'European Region (Frankfurt)', '🇪🇺', 2),
    ('uk', 'United Kingdom', 'UK Region (London)', '🇬🇧', 3),
    ('in', 'India', 'India Region (Mumbai)', '🇮🇳', 4),
    ('ae', 'UAE', 'UAE Region (Dubai)', '🇦🇪', 5),
    ('sg', 'Singapore', 'Southeast Asia Region', '🇸🇬', 6),
    ('au', 'Australia', 'Australia Region (Sydney)', '🇦🇺', 7)
ON CONFLICT (code) DO NOTHING;

CREATE TABLE IF NOT EXISTS region_providers (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    region_code VARCHAR(10) NOT NULL REFERENCES regions(code) ON DELETE CASCADE,
    provider_type VARCHAR(50) NOT NULL CHECK (provider_type IN ('ai', 'whatsapp', 'email', 'storage', 'database', 'redis', 'queue', 'cdn', 'payment')),
    provider_name VARCHAR(255) NOT NULL,
    config JSONB NOT NULL DEFAULT '{}'::jsonb,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    is_default BOOLEAN NOT NULL DEFAULT FALSE,
    priority INTEGER DEFAULT 0,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT unique_region_provider UNIQUE (region_code, provider_type)
);

CREATE TABLE IF NOT EXISTS region_tenant_assignments (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    hotel_id UUID REFERENCES hotels(id) ON DELETE CASCADE,
    agency_id UUID REFERENCES agencies(id) ON DELETE CASCADE,
    region_code VARCHAR(10) NOT NULL REFERENCES regions(code) ON DELETE RESTRICT,
    assigned_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    assigned_by UUID REFERENCES users(id) ON DELETE SET NULL,
    CONSTRAINT unique_hotel_region UNIQUE (hotel_id),
    CONSTRAINT unique_agency_region UNIQUE (agency_id)
);

-- ============================================
-- 9G: Multi-Currency
-- ============================================

CREATE TABLE IF NOT EXISTS currencies (
    code VARCHAR(3) PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    symbol VARCHAR(10) NOT NULL,
    flag VARCHAR(10),
    decimal_places INTEGER NOT NULL DEFAULT 2,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    is_default BOOLEAN NOT NULL DEFAULT FALSE,
    sort_order INTEGER DEFAULT 0,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
);

INSERT INTO currencies (code, name, symbol, flag, decimal_places, is_default, sort_order) VALUES
    ('USD', 'US Dollar', '$', '🇺🇸', 2, TRUE, 1),
    ('EUR', 'Euro', '€', '🇪🇺', 2, FALSE, 2),
    ('GBP', 'British Pound', '£', '🇬🇧', 2, FALSE, 3),
    ('INR', 'Indian Rupee', '₹', '🇮🇳', 2, FALSE, 4),
    ('AED', 'UAE Dirham', 'د.إ', '🇦🇪', 2, FALSE, 5),
    ('SGD', 'Singapore Dollar', 'S$', '🇸🇬', 2, FALSE, 6),
    ('AUD', 'Australian Dollar', 'A$', '🇦🇺', 2, FALSE, 7),
    ('CAD', 'Canadian Dollar', 'C$', '🇨🇦', 2, FALSE, 8),
    ('JPY', 'Japanese Yen', '¥', '🇯🇵', 0, FALSE, 9)
ON CONFLICT (code) DO NOTHING;

CREATE TABLE IF NOT EXISTS exchange_rates (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    from_currency VARCHAR(3) NOT NULL REFERENCES currencies(code),
    to_currency VARCHAR(3) NOT NULL REFERENCES currencies(code),
    rate DECIMAL(18, 8) NOT NULL,
    source VARCHAR(50) DEFAULT 'manual',
    fetched_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT unique_exchange_rate UNIQUE (from_currency, to_currency, fetched_at)
);

CREATE TABLE IF NOT EXISTS tax_rules (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    hotel_id UUID REFERENCES hotels(id) ON DELETE CASCADE,
    agency_id UUID REFERENCES agencies(id) ON DELETE CASCADE,
    region_code VARCHAR(10) REFERENCES regions(code),
    name VARCHAR(255) NOT NULL,
    tax_type VARCHAR(50) NOT NULL CHECK (tax_type IN ('gst', 'vat', 'sales_tax', 'service_tax', 'luxury_tax', 'tourism_tax', 'custom')),
    rate DECIMAL(5, 2) NOT NULL,
    is_percentage BOOLEAN NOT NULL DEFAULT TRUE,
    applies_to JSONB DEFAULT '["booking", "service", "product"]'::jsonb,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE TABLE IF NOT EXISTS currency_preferences (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    hotel_id UUID REFERENCES hotels(id) ON DELETE CASCADE,
    agency_id UUID REFERENCES agencies(id) ON DELETE CASCADE,
    base_currency VARCHAR(3) NOT NULL REFERENCES currencies(code),
    display_currency VARCHAR(3) NOT NULL REFERENCES currencies(code),
    invoice_currency VARCHAR(3) NOT NULL REFERENCES currencies(code),
    payment_currency VARCHAR(3) NOT NULL REFERENCES currencies(code),
    auto_convert BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT unique_hotel_currency UNIQUE (hotel_id),
    CONSTRAINT unique_agency_currency UNIQUE (agency_id)
);

-- ============================================
-- 9H: Multi-Language
-- ============================================

CREATE TABLE IF NOT EXISTS languages (
    code VARCHAR(10) PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    native_name VARCHAR(100),
    flag VARCHAR(10),
    direction VARCHAR(3) NOT NULL DEFAULT 'ltr' CHECK (direction IN ('ltr', 'rtl')),
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    sort_order INTEGER DEFAULT 0,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
);

INSERT INTO languages (code, name, native_name, flag, direction, sort_order) VALUES
    ('en', 'English', 'English', '🇬🇧', 'ltr', 1),
    ('hi', 'Hindi', 'हिन्दी', '🇮🇳', 'ltr', 2),
    ('ar', 'Arabic', 'العربية', '🇦🇪', 'rtl', 3),
    ('fr', 'French', 'Français', '🇫🇷', 'ltr', 4),
    ('de', 'German', 'Deutsch', '🇩🇪', 'ltr', 5),
    ('es', 'Spanish', 'Español', '🇪🇸', 'ltr', 6),
    ('it', 'Italian', 'Italiano', '🇮🇹', 'ltr', 7),
    ('ja', 'Japanese', '日本語', '🇯🇵', 'ltr', 8),
    ('zh', 'Chinese', '中文', '🇨🇳', 'ltr', 9),
    ('pt', 'Portuguese', 'Português', '🇧🇷', 'ltr', 10)
ON CONFLICT (code) DO NOTHING;

CREATE TABLE IF NOT EXISTS translations (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    namespace VARCHAR(100) NOT NULL DEFAULT 'common',
    key VARCHAR(255) NOT NULL,
    language_code VARCHAR(10) NOT NULL REFERENCES languages(code),
    value TEXT NOT NULL,
    context TEXT,
    is_auto_translated BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT unique_translation UNIQUE (namespace, key, language_code)
);

CREATE INDEX IF NOT EXISTS idx_translations_namespace ON translations(namespace);
CREATE INDEX IF NOT EXISTS idx_translations_language ON translations(language_code);
CREATE INDEX IF NOT EXISTS idx_translations_key ON translations(namespace, key);

CREATE TABLE IF NOT EXISTS language_preferences (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    hotel_id UUID REFERENCES hotels(id) ON DELETE CASCADE,
    agency_id UUID REFERENCES agencies(id) ON DELETE CASCADE,
    user_id UUID REFERENCES users(id) ON DELETE CASCADE,
    default_language VARCHAR(10) NOT NULL REFERENCES languages(code) DEFAULT 'en',
    supported_languages JSONB DEFAULT '["en"]'::jsonb,
    auto_detect BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT unique_hotel_lang UNIQUE (hotel_id),
    CONSTRAINT unique_user_lang UNIQUE (user_id)
);

-- ============================================
-- 9I: Enterprise Role Hierarchy
-- ============================================

CREATE TABLE IF NOT EXISTS role_definitions (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name VARCHAR(100) NOT NULL,
    slug VARCHAR(100) UNIQUE NOT NULL,
    description TEXT,
    role_type VARCHAR(30) NOT NULL CHECK (role_type IN ('platform', 'agency', 'hotel', 'custom')),
    level INTEGER NOT NULL DEFAULT 0,
    parent_role_id UUID REFERENCES role_definitions(id) ON DELETE SET NULL,
    is_system BOOLEAN NOT NULL DEFAULT FALSE,
    is_default BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
);

INSERT INTO role_definitions (name, slug, description, role_type, level, is_system) VALUES
    ('Master Admin', 'master_admin', 'Full platform access', 'platform', 1000, TRUE),
    ('Platform Admin', 'platform_admin', 'Platform-level administration', 'platform', 900, TRUE),
    ('Agency Owner', 'agency_owner', 'Agency ownership with billing access', 'agency', 800, TRUE),
    ('Agency Admin', 'agency_admin', 'Agency administration', 'agency', 750, TRUE),
    ('Agency Staff', 'agency_staff', 'Agency support staff', 'agency', 700, TRUE),
    ('Hotel Owner', 'hotel_owner', 'Hotel ownership with billing access', 'hotel', 600, TRUE),
    ('Hotel Admin', 'hotel_admin', 'Hotel administration', 'hotel', 550, TRUE),
    ('General Manager', 'general_manager', 'Hotel general management', 'hotel', 500, TRUE),
    ('Revenue Manager', 'revenue_manager', 'Revenue optimization', 'hotel', 450, TRUE),
    ('Front Office Manager', 'front_office_manager', 'Front desk supervision', 'hotel', 400, TRUE),
    ('Receptionist', 'receptionist', 'Front desk operations', 'hotel', 350, TRUE),
    ('Reservation Agent', 'reservation_agent', 'Booking management', 'hotel', 340, TRUE),
    ('Housekeeping Manager', 'housekeeping_manager', 'Housekeeping supervision', 'hotel', 330, TRUE),
    ('Housekeeping Staff', 'housekeeping_staff', 'Room cleaning tasks', 'hotel', 300, TRUE),
    ('Maintenance Manager', 'maintenance_manager', 'Maintenance supervision', 'hotel', 320, TRUE),
    ('Maintenance Staff', 'maintenance_staff', 'Repair and upkeep tasks', 'hotel', 290, TRUE),
    ('Restaurant Manager', 'restaurant_manager', 'F&B management', 'hotel', 420, TRUE),
    ('Restaurant Staff', 'restaurant_staff', 'Food service staff', 'hotel', 280, TRUE),
    ('Spa Manager', 'spa_manager', 'Spa and wellness supervision', 'hotel', 410, TRUE),
    ('Spa Staff', 'spa_staff', 'Spa service staff', 'hotel', 270, TRUE),
    ('Finance Manager', 'finance_manager', 'Financial operations', 'hotel', 480, TRUE),
    ('Marketing Manager', 'marketing_manager', 'Campaigns and promotions', 'hotel', 460, TRUE),
    ('CRM Manager', 'crm_manager', 'Guest relationship management', 'hotel', 440, TRUE),
    ('Support Agent', 'support_agent', 'Guest support and inquiries', 'hotel', 330, TRUE),
    ('AI Supervisor', 'ai_supervisor', 'AI system oversight', 'hotel', 430, TRUE),
    ('Guest', 'guest', 'Hotel guest with self-service access', 'hotel', 100, TRUE),
    ('Visitor', 'visitor', 'Unauthenticated website visitor', 'hotel', 0, TRUE)
ON CONFLICT (slug) DO NOTHING;

CREATE TABLE IF NOT EXISTS role_permissions (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    role_slug VARCHAR(100) NOT NULL REFERENCES role_definitions(slug) ON DELETE CASCADE,
    resource VARCHAR(100) NOT NULL,
    action VARCHAR(50) NOT NULL,
    conditions JSONB DEFAULT '{}'::jsonb,
    effect VARCHAR(10) NOT NULL DEFAULT 'allow' CHECK (effect IN ('allow', 'deny')),
    priority INTEGER DEFAULT 0,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT unique_role_permission UNIQUE (role_slug, resource, action)
);

-- Insert default permissions for key roles
INSERT INTO role_permissions (role_slug, resource, action, effect) VALUES
    -- Master Admin: everything
    ('master_admin', '*', '*', 'allow'),
    -- Platform Admin: platform-wide management
    ('platform_admin', 'agencies', 'manage', 'allow'),
    ('platform_admin', 'hotels', 'manage', 'allow'),
    ('platform_admin', 'users', 'manage', 'allow'),
    ('platform_admin', 'billing', 'manage', 'allow'),
    ('platform_admin', 'system', 'manage', 'allow'),
    ('platform_admin', 'analytics', 'read', 'allow'),
    -- Agency Owner
    ('agency_owner', 'agency', 'manage', 'allow'),
    ('agency_owner', 'agency.billing', 'manage', 'allow'),
    ('agency_owner', 'agency.team', 'manage', 'allow'),
    ('agency_owner', 'agency.hotels', 'manage', 'allow'),
    ('agency_owner', 'agency.settings', 'manage', 'allow'),
    ('agency_owner', 'agency.analytics', 'read', 'allow'),
    -- Hotel Admin
    ('hotel_admin', 'hotel.settings', 'manage', 'allow'),
    ('hotel_admin', 'hotel.staff', 'manage', 'allow'),
    ('hotel_admin', 'hotel.bookings', 'manage', 'allow'),
    ('hotel_admin', 'hotel.guests', 'manage', 'allow'),
    ('hotel_admin', 'hotel.rooms', 'manage', 'allow'),
    ('hotel_admin', 'hotel.reports', 'read', 'allow'),
    ('hotel_admin', 'hotel.billing', 'read', 'allow');

CREATE TABLE IF NOT EXISTS role_assignments (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role_slug VARCHAR(100) NOT NULL REFERENCES role_definitions(slug),
    hotel_id UUID REFERENCES hotels(id) ON DELETE CASCADE,
    agency_id UUID REFERENCES agencies(id) ON DELETE CASCADE,
    granted_by UUID REFERENCES users(id) ON DELETE SET NULL,
    granted_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    expires_at TIMESTAMP WITH TIME ZONE,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    CONSTRAINT unique_user_role_assignment UNIQUE (user_id, role_slug, hotel_id, agency_id)
);

CREATE TABLE IF NOT EXISTS permission_overrides (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    resource VARCHAR(100) NOT NULL,
    action VARCHAR(50) NOT NULL,
    effect VARCHAR(10) NOT NULL CHECK (effect IN ('allow', 'deny')),
    hotel_id UUID REFERENCES hotels(id) ON DELETE CASCADE,
    agency_id UUID REFERENCES agencies(id) ON DELETE CASCADE,
    granted_by UUID REFERENCES users(id) ON DELETE SET NULL,
    reason TEXT,
    expires_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT unique_user_permission_override UNIQUE (user_id, resource, action)
);

-- ============================================
-- 9J: White Label AI
-- ============================================

CREATE TABLE IF NOT EXISTS ai_personas (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    hotel_id UUID REFERENCES hotels(id) ON DELETE CASCADE,
    agency_id UUID REFERENCES agencies(id) ON DELETE CASCADE,
    name VARCHAR(255) NOT NULL,
    display_name VARCHAR(255),
    avatar_url TEXT,
    personality TEXT,
    tone VARCHAR(50) DEFAULT 'professional' CHECK (tone IN ('professional', 'friendly', 'luxury', 'casual', 'formal', 'playful', 'empathetic', 'custom')),
    greeting_message TEXT,
    voice VARCHAR(100),
    voice_provider VARCHAR(50),
    language VARCHAR(10) DEFAULT 'en',
    knowledge_base_ids JSONB DEFAULT '[]'::jsonb,
    prompt_templates JSONB DEFAULT '{}'::jsonb,
    policies JSONB DEFAULT '{}'::jsonb,
    escalation_rules JSONB DEFAULT '[]'::jsonb,
    email_signature TEXT,
    whatsapp_signature TEXT,
    is_default BOOLEAN NOT NULL DEFAULT FALSE,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    config JSONB DEFAULT '{}'::jsonb,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE TABLE IF NOT EXISTS ai_prompt_templates (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    hotel_id UUID REFERENCES hotels(id) ON DELETE CASCADE,
    agency_id UUID REFERENCES agencies(id) ON DELETE CASCADE,
    name VARCHAR(255) NOT NULL,
    category VARCHAR(50) NOT NULL CHECK (category IN ('greeting', 'booking', 'housekeeping', 'restaurant', 'complaint', 'faq', 'checkout', 'feedback', 'upsell', 'custom')),
    prompt_text TEXT NOT NULL,
    variables JSONB DEFAULT '[]'::jsonb,
    language VARCHAR(10) DEFAULT 'en',
    version INTEGER NOT NULL DEFAULT 1,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE TABLE IF NOT EXISTS ai_escalation_rules (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    hotel_id UUID REFERENCES hotels(id) ON DELETE CASCADE,
    agency_id UUID REFERENCES agencies(id) ON DELETE CASCADE,
    name VARCHAR(255) NOT NULL,
    trigger_type VARCHAR(50) NOT NULL CHECK (trigger_type IN ('keyword', 'sentiment', 'intent', 'repeat_question', 'timeout', 'booking_value', 'guest_tier', 'custom')),
    trigger_config JSONB NOT NULL DEFAULT '{}'::jsonb,
    target_role VARCHAR(100) REFERENCES role_definitions(slug),
    target_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    priority VARCHAR(20) DEFAULT 'medium' CHECK (priority IN ('low', 'medium', 'high', 'urgent')),
    notification_channels JSONB DEFAULT '["dashboard"]'::jsonb,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
);

-- ============================================
-- 9K: Enterprise Marketplace
-- ============================================

CREATE TABLE IF NOT EXISTS marketplace_items (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name VARCHAR(255) NOT NULL,
    slug VARCHAR(100) UNIQUE NOT NULL,
    description TEXT,
    category VARCHAR(50) NOT NULL CHECK (category IN ('plugin', 'theme', 'workflow', 'prompt', 'campaign', 'revenue_template', 'crm_template', 'report', 'integration')),
    item_type VARCHAR(50) NOT NULL,
    publisher_id UUID REFERENCES agencies(id) ON DELETE SET NULL,
    publisher_name VARCHAR(255),
    version VARCHAR(20) NOT NULL DEFAULT '1.0.0',
    price DECIMAL(10,2) NOT NULL DEFAULT 0,
    currency VARCHAR(3) DEFAULT 'USD',
    is_free BOOLEAN NOT NULL DEFAULT FALSE,
    is_active BOOLEAN NOT NULL DEFAULT FALSE,
    is_verified BOOLEAN NOT NULL DEFAULT FALSE,
    permissions_required JSONB DEFAULT '[]'::jsonb,
    screenshots JSONB DEFAULT '[]'::jsonb,
    icon_url TEXT,
    documentation_url TEXT,
    metadata JSONB DEFAULT '{}'::jsonb,
    download_count INTEGER DEFAULT 0,
    rating DECIMAL(2,1) DEFAULT 0,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE TABLE IF NOT EXISTS marketplace_versions (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    item_id UUID NOT NULL REFERENCES marketplace_items(id) ON DELETE CASCADE,
    version VARCHAR(20) NOT NULL,
    changelog TEXT,
    package_url TEXT,
    package_hash VARCHAR(64),
    requirements JSONB DEFAULT '{}'::jsonb,
    is_deprecated BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT unique_item_version UNIQUE (item_id, version)
);

CREATE TABLE IF NOT EXISTS marketplace_installations (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    item_id UUID NOT NULL REFERENCES marketplace_items(id) ON DELETE CASCADE,
    hotel_id UUID REFERENCES hotels(id) ON DELETE CASCADE,
    agency_id UUID REFERENCES agencies(id) ON DELETE CASCADE,
    installed_version VARCHAR(20) NOT NULL,
    status VARCHAR(30) NOT NULL DEFAULT 'installed' CHECK (status IN ('installed', 'active', 'disabled', 'uninstalled')),
    config JSONB DEFAULT '{}'::jsonb,
    installed_by UUID REFERENCES users(id) ON DELETE SET NULL,
    installed_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT unique_hotel_item UNIQUE (item_id, hotel_id)
);

-- ============================================
-- 9L: Enterprise API Platform
-- ============================================

CREATE TABLE IF NOT EXISTS api_clients (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    hotel_id UUID REFERENCES hotels(id) ON DELETE CASCADE,
    agency_id UUID REFERENCES agencies(id) ON DELETE CASCADE,
    name VARCHAR(255) NOT NULL,
    client_id VARCHAR(64) UNIQUE NOT NULL,
    client_secret_hash VARCHAR(255) NOT NULL,
    type VARCHAR(30) NOT NULL CHECK (type IN ('public', 'confidential', 'internal')),
    scopes JSONB DEFAULT '[]'::jsonb,
    permissions JSONB DEFAULT '[]'::jsonb,
    rate_limit INTEGER DEFAULT 100,
    rate_limit_interval VARCHAR(20) DEFAULT 'minute' CHECK (rate_limit_interval IN ('second', 'minute', 'hour', 'day')),
    redirect_uris JSONB DEFAULT '[]'::jsonb,
    allowed_origins JSONB DEFAULT '[]'::jsonb,
    webhook_url TEXT,
    webhook_secret VARCHAR(255),
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    expires_at TIMESTAMP WITH TIME ZONE,
    last_used_at TIMESTAMP WITH TIME ZONE,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE TABLE IF NOT EXISTS api_audit_logs (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    api_client_id UUID REFERENCES api_clients(id) ON DELETE CASCADE,
    hotel_id UUID REFERENCES hotels(id) ON DELETE CASCADE,
    agency_id UUID REFERENCES agencies(id) ON DELETE CASCADE,
    method VARCHAR(10) NOT NULL,
    path TEXT NOT NULL,
    status_code INTEGER,
    ip_address VARCHAR(45),
    user_agent TEXT,
    response_time_ms INTEGER,
    request_size INTEGER,
    response_size INTEGER,
    is_rate_limited BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_api_audit_logs_client ON api_audit_logs(api_client_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_api_audit_logs_hotel ON api_audit_logs(hotel_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_api_audit_logs_path ON api_audit_logs(path);

CREATE TABLE IF NOT EXISTS webhook_endpoints (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    hotel_id UUID REFERENCES hotels(id) ON DELETE CASCADE,
    agency_id UUID REFERENCES agencies(id) ON DELETE CASCADE,
    url TEXT NOT NULL,
    events JSONB NOT NULL DEFAULT '[]'::jsonb,
    secret VARCHAR(255),
    headers JSONB DEFAULT '{}'::jsonb,
    retry_count INTEGER DEFAULT 3,
    timeout_seconds INTEGER DEFAULT 30,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    last_triggered_at TIMESTAMP WITH TIME ZONE,
    last_success_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE TABLE IF NOT EXISTS webhook_deliveries (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    endpoint_id UUID NOT NULL REFERENCES webhook_endpoints(id) ON DELETE CASCADE,
    event VARCHAR(100) NOT NULL,
    payload JSONB NOT NULL,
    status VARCHAR(30) NOT NULL CHECK (status IN ('pending', 'delivering', 'delivered', 'failed', 'retrying')),
    attempt_count INTEGER DEFAULT 0,
    max_attempts INTEGER DEFAULT 3,
    status_code INTEGER,
    response_body TEXT,
    error_message TEXT,
    completed_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_webhook_deliveries_endpoint ON webhook_deliveries(endpoint_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_webhook_deliveries_status ON webhook_deliveries(status);

-- ============================================
-- 9M: Enterprise Billing & Licensing
-- ============================================

CREATE TABLE IF NOT EXISTS billing_features (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    feature_code VARCHAR(100) UNIQUE NOT NULL,
    name VARCHAR(255) NOT NULL,
    description TEXT,
    category VARCHAR(50) NOT NULL CHECK (category IN ('ai', 'whatsapp', 'storage', 'api', 'seats', 'marketplace', 'ota', 'email', 'sms', 'premium')),
    billing_type VARCHAR(30) NOT NULL CHECK (billing_type IN ('flat', 'per_seat', 'per_hotel', 'usage', 'tiered', 'one_time')),
    unit VARCHAR(50),
    unit_price DECIMAL(10,4),
    currency VARCHAR(3) DEFAULT 'USD',
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
);

INSERT INTO billing_features (feature_code, name, description, category, billing_type, unit) VALUES
    ('ai_tokens', 'AI Token Usage', 'AI processing tokens consumed', 'ai', 'usage', 'token'),
    ('whatsapp_messages', 'WhatsApp Messages', 'Outbound WhatsApp messages', 'whatsapp', 'usage', 'message'),
    ('storage_gb', 'Storage', 'File and knowledge base storage', 'storage', 'usage', 'gb'),
    ('api_calls', 'API Calls', 'API requests', 'api', 'usage', 'request'),
    ('staff_seats', 'Staff Seats', 'Active staff accounts', 'seats', 'per_seat', 'seat'),
    ('hotels_count', 'Hotels', 'Active hotel properties', 'seats', 'per_hotel', 'hotel'),
    ('marketplace_transaction', 'Marketplace', 'Marketplace purchases', 'marketplace', 'one_time', 'purchase')
ON CONFLICT (feature_code) DO NOTHING;

CREATE TABLE IF NOT EXISTS billing_plans (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    plan_code VARCHAR(50) UNIQUE NOT NULL,
    name VARCHAR(255) NOT NULL,
    description TEXT,
    category VARCHAR(30) NOT NULL CHECK (category IN ('agency', 'hotel', 'addon', 'custom')),
    billing_cycle VARCHAR(20) NOT NULL DEFAULT 'monthly' CHECK (billing_cycle IN ('monthly', 'annual', 'quarterly', 'weekly')),
    base_price DECIMAL(12,2) NOT NULL DEFAULT 0,
    currency VARCHAR(3) DEFAULT 'USD',
    features JSONB DEFAULT '[]'::jsonb,
    limits JSONB DEFAULT '{}'::jsonb,
    metadata JSONB DEFAULT '{}'::jsonb,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    sort_order INTEGER DEFAULT 0,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE TABLE IF NOT EXISTS subscriptions (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    hotel_id UUID REFERENCES hotels(id) ON DELETE CASCADE,
    agency_id UUID REFERENCES agencies(id) ON DELETE CASCADE,
    plan_id UUID REFERENCES billing_plans(id) ON DELETE SET NULL,
    status VARCHAR(30) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'past_due', 'canceled', 'expired', 'trialing', 'suspended')),
    current_period_start DATE NOT NULL,
    current_period_end DATE NOT NULL,
    trial_end DATE,
    canceled_at TIMESTAMP WITH TIME ZONE,
    auto_renew BOOLEAN NOT NULL DEFAULT TRUE,
    grace_period_end DATE,
    metadata JSONB DEFAULT '{}'::jsonb,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE TABLE IF NOT EXISTS license_keys (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    license_key VARCHAR(64) UNIQUE NOT NULL,
    hotel_id UUID REFERENCES hotels(id) ON DELETE CASCADE,
    agency_id UUID REFERENCES agencies(id) ON DELETE CASCADE,
    plan_id UUID REFERENCES billing_plans(id) ON DELETE SET NULL,
    status VARCHAR(30) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'expired', 'revoked', 'suspended')),
    issued_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    expires_at TIMESTAMP WITH TIME ZONE,
    activated_at TIMESTAMP WITH TIME ZONE,
    activation_count INTEGER DEFAULT 0,
    max_activations INTEGER DEFAULT 1,
    metadata JSONB DEFAULT '{}'::jsonb,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE TABLE IF NOT EXISTS invoices (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    hotel_id UUID REFERENCES hotels(id) ON DELETE CASCADE,
    agency_id UUID REFERENCES agencies(id) ON DELETE CASCADE,
    subscription_id UUID REFERENCES subscriptions(id) ON DELETE SET NULL,
    invoice_number VARCHAR(50) NOT NULL,
    status VARCHAR(30) NOT NULL DEFAULT 'pending' CHECK (status IN ('draft', 'pending', 'paid', 'overdue', 'cancelled', 'refunded', 'void')),
    currency VARCHAR(3) NOT NULL DEFAULT 'USD',
    subtotal DECIMAL(14,2) NOT NULL DEFAULT 0,
    tax_amount DECIMAL(14,2) NOT NULL DEFAULT 0,
    discount_amount DECIMAL(14,2) NOT NULL DEFAULT 0,
    total_amount DECIMAL(14,2) NOT NULL DEFAULT 0,
    amount_paid DECIMAL(14,2) DEFAULT 0,
    due_date DATE,
    paid_at TIMESTAMP WITH TIME ZONE,
    line_items JSONB DEFAULT '[]'::jsonb,
    billing_details JSONB DEFAULT '{}'::jsonb,
    payment_method VARCHAR(50),
    payment_intent_id VARCHAR(255),
    pdf_url TEXT,
    metadata JSONB DEFAULT '{}'::jsonb,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT unique_hotel_invoice UNIQUE (hotel_id, invoice_number)
);

CREATE INDEX IF NOT EXISTS idx_invoices_hotel ON invoices(hotel_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_invoices_agency ON invoices(agency_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_invoices_status ON invoices(status);
CREATE INDEX IF NOT EXISTS idx_invoices_due ON invoices(due_date) WHERE status IN ('pending', 'overdue');
CREATE INDEX IF NOT EXISTS idx_subscriptions_hotel ON subscriptions(hotel_id);
CREATE INDEX IF NOT EXISTS idx_subscriptions_agency ON subscriptions(agency_id);
CREATE INDEX IF NOT EXISTS idx_subscriptions_status ON subscriptions(status);
CREATE INDEX IF NOT EXISTS idx_license_keys_key ON license_keys(license_key);
CREATE INDEX IF NOT EXISTS idx_license_keys_hotel ON license_keys(hotel_id);

-- ============================================
-- 9N: Compliance & Governance
-- ============================================

CREATE TABLE IF NOT EXISTS consent_records (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    hotel_id UUID REFERENCES hotels(id) ON DELETE CASCADE,
    guest_id UUID REFERENCES guests(id) ON DELETE CASCADE,
    user_id UUID REFERENCES users(id) ON DELETE CASCADE,
    consent_type VARCHAR(50) NOT NULL CHECK (consent_type IN ('terms', 'privacy', 'marketing', 'data_processing', 'cookies', 'whatsapp', 'email', 'sms', 'phone')),
    granted BOOLEAN NOT NULL,
    ip_address VARCHAR(45),
    user_agent TEXT,
    consent_version VARCHAR(20),
    granted_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    revoked_at TIMESTAMP WITH TIME ZONE
);

CREATE TABLE IF NOT EXISTS data_retention_policies (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    agency_id UUID REFERENCES agencies(id) ON DELETE CASCADE,
    hotel_id UUID REFERENCES hotels(id) ON DELETE CASCADE,
    data_category VARCHAR(100) NOT NULL,
    retention_days INTEGER NOT NULL,
    action VARCHAR(30) NOT NULL DEFAULT 'delete' CHECK (action IN ('delete', 'anonymize', 'archive')),
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE TABLE IF NOT EXISTS privacy_requests (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    hotel_id UUID REFERENCES hotels(id) ON DELETE CASCADE,
    agency_id UUID REFERENCES agencies(id) ON DELETE CASCADE,
    guest_id UUID REFERENCES guests(id) ON DELETE CASCADE,
    user_id UUID REFERENCES users(id) ON DELETE CASCADE,
    request_type VARCHAR(50) NOT NULL CHECK (request_type IN ('access', 'rectification', 'erasure', 'restrict', 'portability', 'objection')),
    status VARCHAR(30) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'processing', 'completed', 'rejected', 'expired')),
    details TEXT,
    response_data JSONB,
    completed_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE TABLE IF NOT EXISTS compliance_audits (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    agency_id UUID REFERENCES agencies(id) ON DELETE CASCADE,
    hotel_id UUID REFERENCES hotels(id) ON DELETE CASCADE,
    framework VARCHAR(50) NOT NULL CHECK (framework IN ('gdpr', 'soc2', 'iso27001', 'pci_dss', 'hipaa', 'local')),
    audit_type VARCHAR(30) NOT NULL CHECK (audit_type IN ('self_assessment', 'automated', 'external', 'continuous')),
    status VARCHAR(30) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'in_progress', 'completed', 'failed', 'remediated')),
    score DECIMAL(5,2),
    findings JSONB DEFAULT '[]'::jsonb,
    recommendations JSONB DEFAULT '[]'::jsonb,
    report_url TEXT,
    completed_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
);

-- ============================================
-- 9O: Enterprise Monitoring
-- ============================================

CREATE TABLE IF NOT EXISTS monitor_metrics (
    id BIGSERIAL PRIMARY KEY,
    hotel_id UUID REFERENCES hotels(id) ON DELETE CASCADE,
    agency_id UUID REFERENCES agencies(id) ON DELETE CASCADE,
    region_code VARCHAR(10),
    metric_name VARCHAR(100) NOT NULL,
    metric_group VARCHAR(50) NOT NULL CHECK (metric_group IN ('system', 'ai', 'whatsapp', 'api', 'database', 'redis', 'queue', 'storage', 'ota', 'realtime')),
    metric_value DECIMAL(20,4) NOT NULL,
    unit VARCHAR(50),
    tags JSONB DEFAULT '{}'::jsonb,
    recorded_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_monitor_metrics_name_time ON monitor_metrics(metric_name, recorded_at DESC);
CREATE INDEX IF NOT EXISTS idx_monitor_metrics_group ON monitor_metrics(metric_group, recorded_at DESC);
CREATE INDEX IF NOT EXISTS idx_monitor_metrics_hotel ON monitor_metrics(hotel_id, recorded_at DESC);
CREATE INDEX IF NOT EXISTS idx_monitor_metrics_region ON monitor_metrics(region_code, recorded_at DESC);

CREATE TABLE IF NOT EXISTS monitor_alerts (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    hotel_id UUID REFERENCES hotels(id) ON DELETE CASCADE,
    agency_id UUID REFERENCES agencies(id) ON DELETE CASCADE,
    region_code VARCHAR(10),
    alert_name VARCHAR(255) NOT NULL,
    alert_type VARCHAR(50) NOT NULL CHECK (alert_type IN ('threshold', 'anomaly', 'heartbeat', 'change', 'predictive')),
    severity VARCHAR(20) NOT NULL CHECK (severity IN ('info', 'warning', 'critical', 'emergency')),
    metric_name VARCHAR(100),
    metric_value DECIMAL(20,4),
    threshold_value DECIMAL(20,4),
    message TEXT,
    status VARCHAR(30) NOT NULL DEFAULT 'firing' CHECK (status IN ('firing', 'acknowledged', 'resolved', 'silenced')),
    acknowledged_by UUID REFERENCES users(id) ON DELETE SET NULL,
    acknowledged_at TIMESTAMP WITH TIME ZONE,
    resolved_at TIMESTAMP WITH TIME ZONE,
    metadata JSONB DEFAULT '{}'::jsonb,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_monitor_alerts_status ON monitor_alerts(status);
CREATE INDEX IF NOT EXISTS idx_monitor_alerts_severity ON monitor_alerts(severity);
CREATE INDEX IF NOT EXISTS idx_monitor_alerts_hotel ON monitor_alerts(hotel_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_monitor_alerts_type ON monitor_alerts(alert_type);

CREATE TABLE IF NOT EXISTS incidents (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    hotel_id UUID REFERENCES hotels(id) ON DELETE CASCADE,
    agency_id UUID REFERENCES agencies(id) ON DELETE CASCADE,
    region_code VARCHAR(10),
    title VARCHAR(255) NOT NULL,
    description TEXT,
    severity VARCHAR(20) NOT NULL CHECK (severity IN ('minor', 'major', 'critical', 'emergency')),
    status VARCHAR(30) NOT NULL DEFAULT 'investigating' CHECK (status IN ('investigating', 'identified', 'monitoring', 'resolved', 'postmortem')),
    component VARCHAR(100),
    root_cause TEXT,
    resolution_notes TEXT,
    detected_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    acknowledged_at TIMESTAMP WITH TIME ZONE,
    resolved_at TIMESTAMP WITH TIME ZONE,
    metadata JSONB DEFAULT '{}'::jsonb,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE TABLE IF NOT EXISTS incident_timeline (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    incident_id UUID NOT NULL REFERENCES incidents(id) ON DELETE CASCADE,
    event_type VARCHAR(50) NOT NULL,
    message TEXT NOT NULL,
    metadata JSONB DEFAULT '{}'::jsonb,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_incidents_status ON incidents(status);
CREATE INDEX IF NOT EXISTS idx_incidents_severity ON incidents(severity);
CREATE INDEX IF NOT EXISTS idx_incidents_hotel ON incidents(hotel_id);
CREATE INDEX IF NOT EXISTS idx_incident_timeline_incident ON incident_timeline(incident_id);

-- ============================================
-- RLS Policies for all new Phase 9 tables
-- ============================================

ALTER TABLE agencies ENABLE ROW LEVEL SECURITY;
ALTER TABLE agency_domains ENABLE ROW LEVEL SECURITY;
ALTER TABLE agency_team ENABLE ROW LEVEL SECURITY;
ALTER TABLE agency_api_keys ENABLE ROW LEVEL SECURITY;
ALTER TABLE agency_audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE agency_billing_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE agency_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE agency_invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE agency_usage_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE provisioning_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE provisioning_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE provisioning_tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE brand_themes ENABLE ROW LEVEL SECURITY;
ALTER TABLE brand_assets ENABLE ROW LEVEL SECURITY;
ALTER TABLE brand_email_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE brand_whatsapp_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE brand_invoice_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE brand_qr_codes ENABLE ROW LEVEL SECURITY;
ALTER TABLE custom_domains ENABLE ROW LEVEL SECURITY;
ALTER TABLE region_tenant_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE currency_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE language_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE role_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE permission_overrides ENABLE ROW LEVEL SECURITY;
ALTER TABLE ai_personas ENABLE ROW LEVEL SECURITY;
ALTER TABLE ai_prompt_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE ai_escalation_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace_installations ENABLE ROW LEVEL SECURITY;
ALTER TABLE api_clients ENABLE ROW LEVEL SECURITY;
ALTER TABLE api_audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE webhook_endpoints ENABLE ROW LEVEL SECURITY;
ALTER TABLE webhook_deliveries ENABLE ROW LEVEL SECURITY;
ALTER TABLE subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE license_keys ENABLE ROW LEVEL SECURITY;
ALTER TABLE invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE consent_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE data_retention_policies ENABLE ROW LEVEL SECURITY;
ALTER TABLE privacy_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE compliance_audits ENABLE ROW LEVEL SECURITY;
ALTER TABLE monitor_metrics ENABLE ROW LEVEL SECURITY;
ALTER TABLE monitor_alerts ENABLE ROW LEVEL SECURITY;
ALTER TABLE incidents ENABLE ROW LEVEL SECURITY;
ALTER TABLE incident_timeline ENABLE ROW LEVEL SECURITY;

-- RLS Helper Functions
CREATE OR REPLACE FUNCTION get_current_hotel_id()
RETURNS UUID AS $$
    SELECT NULLIF(current_setting('app.current_hotel_id', true), '')::UUID;
$$ LANGUAGE SQL STABLE;

CREATE OR REPLACE FUNCTION get_current_agency_id()
RETURNS UUID AS $$
    SELECT NULLIF(current_setting('app.current_agency_id', true), '')::UUID;
$$ LANGUAGE SQL STABLE;

CREATE OR REPLACE FUNCTION get_current_user_id()
RETURNS UUID AS $$
    SELECT NULLIF(current_setting('app.current_user_id', true), '')::UUID;
$$ LANGUAGE SQL STABLE;

-- Agency-level RLS (agencies can only see their own data)
CREATE POLICY agency_isolation ON agencies
    FOR ALL USING (id = get_current_agency_id() OR EXISTS (
        SELECT 1 FROM agency_team WHERE agency_id = agencies.id AND user_id = get_current_user_id()
    ));

CREATE POLICY agency_domains_isolation ON agency_domains
    FOR ALL USING (agency_id = get_current_agency_id());

CREATE POLICY agency_team_isolation ON agency_team
    FOR ALL USING (agency_id = get_current_agency_id());

CREATE POLICY agency_api_keys_isolation ON agency_api_keys
    FOR ALL USING (agency_id = get_current_agency_id());

CREATE POLICY agency_audit_logs_isolation ON agency_audit_logs
    FOR ALL USING (agency_id = get_current_agency_id());

CREATE POLICY agency_billing_isolation ON agency_billing_plans
    FOR ALL USING (agency_id = get_current_agency_id());

CREATE POLICY agency_subscriptions_isolation ON agency_subscriptions
    FOR ALL USING (agency_id = get_current_agency_id());

CREATE POLICY agency_invoices_isolation ON agency_invoices
    FOR ALL USING (agency_id = get_current_agency_id());

CREATE POLICY agency_usage_isolation ON agency_usage_records
    FOR ALL USING (agency_id = get_current_agency_id());

-- Hotel-scoped RLS with agency fallback
CREATE POLICY provisioning_templates_isolation ON provisioning_templates
    FOR ALL USING (
        hotel_id = get_current_hotel_id() OR
        agency_id = get_current_agency_id() OR
        is_global = TRUE
    );

CREATE POLICY provisioning_jobs_isolation ON provisioning_jobs
    FOR ALL USING (
        hotel_id = get_current_hotel_id() OR
        agency_id = get_current_agency_id()
    );

CREATE POLICY provisioning_tasks_isolation ON provisioning_tasks
    FOR ALL USING (
        job_id IN (SELECT id FROM provisioning_jobs WHERE hotel_id = get_current_hotel_id() OR agency_id = get_current_agency_id())
    );

-- Branding isolation
CREATE POLICY brand_themes_isolation ON brand_themes
    FOR ALL USING (
        hotel_id = get_current_hotel_id() OR
        agency_id = get_current_agency_id()
    );

CREATE POLICY brand_assets_isolation ON brand_assets
    FOR ALL USING (
        hotel_id = get_current_hotel_id() OR
        agency_id = get_current_agency_id()
    );

CREATE POLICY brand_email_templates_isolation ON brand_email_templates
    FOR ALL USING (
        hotel_id = get_current_hotel_id() OR
        agency_id = get_current_agency_id()
    );

CREATE POLICY brand_whatsapp_templates_isolation ON brand_whatsapp_templates
    FOR ALL USING (
        hotel_id = get_current_hotel_id() OR
        agency_id = get_current_agency_id()
    );

CREATE POLICY brand_invoice_templates_isolation ON brand_invoice_templates
    FOR ALL USING (
        hotel_id = get_current_hotel_id() OR
        agency_id = get_current_agency_id()
    );

CREATE POLICY brand_qr_codes_isolation ON brand_qr_codes
    FOR ALL USING (
        hotel_id = get_current_hotel_id() OR
        agency_id = get_current_agency_id()
    );

-- Domain isolation
CREATE POLICY custom_domains_isolation ON custom_domains
    FOR ALL USING (
        hotel_id = get_current_hotel_id() OR
        agency_id = get_current_agency_id()
    );

-- Regional isolation
CREATE POLICY region_tenant_assignments_isolation ON region_tenant_assignments
    FOR ALL USING (
        hotel_id = get_current_hotel_id() OR
        agency_id = get_current_agency_id()
    );

-- Currency isolation
CREATE POLICY currency_preferences_isolation ON currency_preferences
    FOR ALL USING (
        hotel_id = get_current_hotel_id() OR
        agency_id = get_current_agency_id()
    );

-- Language isolation
CREATE POLICY language_preferences_isolation ON language_preferences
    FOR ALL USING (
        hotel_id = get_current_hotel_id() OR
        agency_id = get_current_agency_id() OR
        user_id = get_current_user_id()
    );

-- AI isolation
CREATE POLICY ai_personas_isolation ON ai_personas
    FOR ALL USING (
        hotel_id = get_current_hotel_id() OR
        agency_id = get_current_agency_id()
    );

CREATE POLICY ai_prompt_templates_isolation ON ai_prompt_templates
    FOR ALL USING (
        hotel_id = get_current_hotel_id() OR
        agency_id = get_current_agency_id()
    );

CREATE POLICY ai_escalation_rules_isolation ON ai_escalation_rules
    FOR ALL USING (
        hotel_id = get_current_hotel_id() OR
        agency_id = get_current_agency_id()
    );

-- Marketplace isolation (installations scoped)
CREATE POLICY marketplace_installations_isolation ON marketplace_installations
    FOR ALL USING (
        hotel_id = get_current_hotel_id() OR
        agency_id = get_current_agency_id()
    );

-- API isolation
CREATE POLICY api_clients_isolation ON api_clients
    FOR ALL USING (
        hotel_id = get_current_hotel_id() OR
        agency_id = get_current_agency_id()
    );

CREATE POLICY api_audit_logs_isolation ON api_audit_logs
    FOR ALL USING (
        hotel_id = get_current_hotel_id() OR
        agency_id = get_current_agency_id()
    );

CREATE POLICY webhook_endpoints_isolation ON webhook_endpoints
    FOR ALL USING (
        hotel_id = get_current_hotel_id() OR
        agency_id = get_current_agency_id()
    );

CREATE POLICY webhook_deliveries_isolation ON webhook_deliveries
    FOR ALL USING (
        endpoint_id IN (SELECT id FROM webhook_endpoints WHERE hotel_id = get_current_hotel_id() OR agency_id = get_current_agency_id())
    );

-- Billing & subscription isolation
CREATE POLICY subscriptions_isolation ON subscriptions
    FOR ALL USING (
        hotel_id = get_current_hotel_id() OR
        agency_id = get_current_agency_id()
    );

CREATE POLICY license_keys_isolation ON license_keys
    FOR ALL USING (
        hotel_id = get_current_hotel_id() OR
        agency_id = get_current_agency_id()
    );

CREATE POLICY invoices_isolation ON invoices
    FOR ALL USING (
        hotel_id = get_current_hotel_id() OR
        agency_id = get_current_agency_id()
    );

-- Compliance isolation
CREATE POLICY consent_records_isolation ON consent_records
    FOR ALL USING (
        hotel_id = get_current_hotel_id() OR
        guest_id IN (SELECT id FROM guests WHERE hotel_id = get_current_hotel_id())
    );

CREATE POLICY data_retention_policies_isolation ON data_retention_policies
    FOR ALL USING (
        hotel_id = get_current_hotel_id() OR
        agency_id = get_current_agency_id()
    );

CREATE POLICY privacy_requests_isolation ON privacy_requests
    FOR ALL USING (
        hotel_id = get_current_hotel_id() OR
        agency_id = get_current_agency_id()
    );

CREATE POLICY compliance_audits_isolation ON compliance_audits
    FOR ALL USING (
        hotel_id = get_current_hotel_id() OR
        agency_id = get_current_agency_id()
    );

-- Monitoring isolation
CREATE POLICY monitor_metrics_isolation ON monitor_metrics
    FOR ALL USING (
        hotel_id = get_current_hotel_id() OR
        agency_id = get_current_agency_id() OR
        region_code IS NOT NULL
    );

CREATE POLICY monitor_alerts_isolation ON monitor_alerts
    FOR ALL USING (
        hotel_id = get_current_hotel_id() OR
        agency_id = get_current_agency_id()
    );

CREATE POLICY incidents_isolation ON incidents
    FOR ALL USING (
        hotel_id = get_current_hotel_id() OR
        agency_id = get_current_agency_id()
    );

CREATE POLICY incident_timeline_isolation ON incident_timeline
    FOR ALL USING (
        incident_id IN (SELECT id FROM incidents WHERE hotel_id = get_current_hotel_id() OR agency_id = get_current_agency_id())
    );

-- Add agency_id column to existing hotels table for agency-hotel relationship
ALTER TABLE hotels ADD COLUMN IF NOT EXISTS agency_id UUID REFERENCES agencies(id) ON DELETE SET NULL;
ALTER TABLE hotels ADD COLUMN IF NOT EXISTS status VARCHAR(30) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended', 'archived', 'provisioning'));
ALTER TABLE hotels ADD COLUMN IF NOT EXISTS region_code VARCHAR(10) REFERENCES regions(code);
ALTER TABLE hotels ADD COLUMN IF NOT EXISTS branding JSONB DEFAULT '{}'::jsonb;
ALTER TABLE hotels ADD COLUMN IF NOT EXISTS ai_config JSONB DEFAULT '{}'::jsonb;
ALTER TABLE hotels ADD COLUMN IF NOT EXISTS white_label_config JSONB DEFAULT '{}'::jsonb;
ALTER TABLE hotels ADD COLUMN IF NOT EXISTS subscription_plan_id UUID REFERENCES billing_plans(id) ON DELETE SET NULL;

-- Add agency_id and role to users table
ALTER TABLE users ADD COLUMN IF NOT EXISTS agency_id UUID REFERENCES agencies(id) ON DELETE SET NULL;
ALTER TABLE users ADD COLUMN IF NOT EXISTS display_name VARCHAR(255);
ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar_url TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS phone VARCHAR(50);
ALTER TABLE users ADD COLUMN IF NOT EXISTS preferred_language VARCHAR(10) DEFAULT 'en';
ALTER TABLE users ADD COLUMN IF NOT EXISTS theme_preferences JSONB DEFAULT '{}'::jsonb;

-- Drop and recreate the role check constraint to include new roles
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_check;
ALTER TABLE users ADD CONSTRAINT users_role_check
    CHECK (role IN ('Master Admin', 'Platform Admin', 'Agency Owner', 'Agency Admin', 'Agency Staff',
                    'Hotel Owner', 'Hotel Admin', 'General Manager', 'Revenue Manager',
                    'Front Office Manager', 'Receptionist', 'Reservation Agent',
                    'Housekeeping Manager', 'Housekeeping Staff',
                    'Maintenance Manager', 'Maintenance Staff',
                    'Restaurant Manager', 'Restaurant Staff',
                    'Spa Manager', 'Spa Staff',
                    'Finance Manager', 'Marketing Manager', 'CRM Manager',
                    'Support Agent', 'AI Supervisor',
                    'Super Admin', 'Manager', 'Staff'));

-- Indexes for new columns
CREATE INDEX IF NOT EXISTS idx_hotels_agency ON hotels(agency_id);
CREATE INDEX IF NOT EXISTS idx_hotels_status ON hotels(status);
CREATE INDEX IF NOT EXISTS idx_hotels_region ON hotels(region_code);
CREATE INDEX IF NOT EXISTS idx_users_agency ON users(agency_id);

-- ============================================
-- 9P: Scalability & Performance Indexes
-- ============================================

-- Partitioning support for large-scale tables
CREATE TABLE IF NOT EXISTS table_partition_config (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    table_name VARCHAR(100) NOT NULL,
    partition_column VARCHAR(100) NOT NULL,
    partition_type VARCHAR(20) NOT NULL CHECK (partition_type IN ('range', 'list', 'hash')),
    partition_interval INTERVAL,
    is_active BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT unique_table_partition UNIQUE (table_name)
);

-- Performance monitoring aggregation table
CREATE TABLE IF NOT EXISTS query_performance_stats (
    id BIGSERIAL PRIMARY KEY,
    query_hash VARCHAR(32) NOT NULL,
    query_text TEXT NOT NULL,
    avg_execution_time_ms DECIMAL(10,2),
    max_execution_time_ms DECIMAL(10,2),
    min_execution_time_ms DECIMAL(10,2),
    execution_count INTEGER DEFAULT 1,
    rows_avg DECIMAL(10,2),
    cache_hit_ratio DECIMAL(5,4),
    last_executed_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_query_performance_hash ON query_performance_stats(query_hash);
CREATE INDEX IF NOT EXISTS idx_query_performance_slow ON query_performance_stats(avg_execution_time_ms DESC);
