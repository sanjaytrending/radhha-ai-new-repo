-- Radha AI — Phase 9: Enterprise Production Infrastructure
-- AI Evaluation Results, Tenant Quotas, Consent Tracking

-- 1. AI Evaluation Results
CREATE TABLE IF NOT EXISTS ai_evaluation_results (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    hotel_id UUID REFERENCES hotels(id) ON DELETE CASCADE,
    suite_name VARCHAR(255) NOT NULL,
    total_queries INTEGER NOT NULL DEFAULT 0,
    passed INTEGER NOT NULL DEFAULT 0,
    failed INTEGER NOT NULL DEFAULT 0,
    average_score NUMERIC(5,2) NOT NULL DEFAULT 0,
    evaluated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
);

ALTER TABLE ai_evaluation_results ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS ai_evaluation_results_isolation ON ai_evaluation_results;
CREATE POLICY ai_evaluation_results_isolation ON ai_evaluation_results
    USING (hotel_id IS NULL OR hotel_id = current_setting('app.current_hotel_id')::uuid);

CREATE INDEX IF NOT EXISTS idx_ai_evaluation_results_hotel ON ai_evaluation_results(hotel_id);
CREATE INDEX IF NOT EXISTS idx_ai_evaluation_results_suite ON ai_evaluation_results(suite_name);

-- 2. Tenant Quotas and Usage Tracking
CREATE TABLE IF NOT EXISTS tenant_quotas (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    hotel_id UUID UNIQUE NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
    ai_tokens_monthly_limit BIGINT NOT NULL DEFAULT 10000000,
    ai_tokens_monthly_used BIGINT NOT NULL DEFAULT 0,
    storage_bytes_limit BIGINT NOT NULL DEFAULT 524288000,
    storage_bytes_used BIGINT NOT NULL DEFAULT 0,
    api_requests_daily_limit INTEGER NOT NULL DEFAULT 10000,
    api_requests_daily_used INTEGER NOT NULL DEFAULT 0,
    whatsapp_messages_monthly_limit INTEGER NOT NULL DEFAULT 50000,
    whatsapp_messages_monthly_used INTEGER NOT NULL DEFAULT 0,
    max_concurrent_connections INTEGER NOT NULL DEFAULT 50,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
);

ALTER TABLE tenant_quotas ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_quotas_isolation ON tenant_quotas;
CREATE POLICY tenant_quotas_isolation ON tenant_quotas
    USING (hotel_id = current_setting('app.current_hotel_id')::uuid);

CREATE INDEX IF NOT EXISTS idx_tenant_quotas_hotel ON tenant_quotas(hotel_id);

-- Quota check function
CREATE OR REPLACE FUNCTION check_tenant_quota(
    p_hotel_id UUID,
    p_quota_type TEXT,
    p_amount BIGINT DEFAULT 1
) RETURNS BOOLEAN AS $$
DECLARE
    v_quota tenant_quotas%ROWTYPE;
BEGIN
    SELECT * INTO v_quota FROM tenant_quotas WHERE hotel_id = p_hotel_id;
    IF NOT FOUND THEN
        RETURN TRUE;
    END IF;

    CASE p_quota_type
        WHEN 'ai_tokens' THEN
            RETURN (v_quota.ai_tokens_monthly_used + p_amount) <= v_quota.ai_tokens_monthly_limit;
        WHEN 'storage' THEN
            RETURN (v_quota.storage_bytes_used + p_amount) <= v_quota.storage_bytes_limit;
        WHEN 'api_requests' THEN
            RETURN (v_quota.api_requests_daily_used + p_amount) <= v_quota.api_requests_daily_limit;
        WHEN 'whatsapp' THEN
            RETURN (v_quota.whatsapp_messages_monthly_used + p_amount) <= v_quota.whatsapp_messages_monthly_limit;
        ELSE
            RETURN TRUE;
    END CASE;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Quota increment function
CREATE OR REPLACE FUNCTION increment_tenant_usage(
    p_hotel_id UUID,
    p_quota_type TEXT,
    p_amount BIGINT DEFAULT 1
) RETURNS VOID AS $$
BEGIN
    INSERT INTO tenant_quotas (hotel_id, ai_tokens_monthly_used, storage_bytes_used, api_requests_daily_used, whatsapp_messages_monthly_used)
    VALUES (p_hotel_id, 0, 0, 0, 0)
    ON CONFLICT (hotel_id) DO NOTHING;

    CASE p_quota_type
        WHEN 'ai_tokens' THEN
            UPDATE tenant_quotas SET ai_tokens_monthly_used = ai_tokens_monthly_used + p_amount, updated_at = CURRENT_TIMESTAMP
            WHERE hotel_id = p_hotel_id;
        WHEN 'storage' THEN
            UPDATE tenant_quotas SET storage_bytes_used = storage_bytes_used + p_amount, updated_at = CURRENT_TIMESTAMP
            WHERE hotel_id = p_hotel_id;
        WHEN 'api_requests' THEN
            UPDATE tenant_quotas SET api_requests_daily_used = api_requests_daily_used + p_amount, updated_at = CURRENT_TIMESTAMP
            WHERE hotel_id = p_hotel_id;
        WHEN 'whatsapp' THEN
            UPDATE tenant_quotas SET whatsapp_messages_monthly_used = whatsapp_messages_monthly_used + p_amount, updated_at = CURRENT_TIMESTAMP
            WHERE hotel_id = p_hotel_id;
        ELSE
            NULL;
    END CASE;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 3. Consent Records (GDPR Art.7)
CREATE TABLE IF NOT EXISTS consent_records (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    hotel_id UUID NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
    guest_id UUID REFERENCES guests(id) ON DELETE CASCADE,
    consent_type VARCHAR(100) NOT NULL CHECK (consent_type IN (
        'data_processing', 'marketing', 'whatsapp_communication',
        'data_sharing', 'analytics', 'third_party'
    )),
    granted BOOLEAN NOT NULL DEFAULT TRUE,
    ip_address VARCHAR(45),
    user_agent TEXT,
    consent_version VARCHAR(20) NOT NULL DEFAULT '1.0',
    granted_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    revoked_at TIMESTAMP WITH TIME ZONE
);

ALTER TABLE consent_records ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS consent_records_isolation ON consent_records;
CREATE POLICY consent_records_isolation ON consent_records
    USING (hotel_id = current_setting('app.current_hotel_id')::uuid);

CREATE INDEX IF NOT EXISTS idx_consent_records_guest ON consent_records(guest_id);
CREATE INDEX IF NOT EXISTS idx_consent_records_hotel ON consent_records(hotel_id);

-- 4. Periodic Quota Reset Function (run via cron monthly)
CREATE OR REPLACE FUNCTION reset_monthly_quotas() RETURNS VOID AS $$
BEGIN
    UPDATE tenant_quotas
    SET ai_tokens_monthly_used = 0,
        whatsapp_messages_monthly_used = 0,
        updated_at = CURRENT_TIMESTAMP;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 5. Periodic Daily Quota Reset Function (run via cron daily)
CREATE OR REPLACE FUNCTION reset_daily_quotas() RETURNS VOID AS $$
BEGIN
    UPDATE tenant_quotas
    SET api_requests_daily_used = 0,
        updated_at = CURRENT_TIMESTAMP;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;
