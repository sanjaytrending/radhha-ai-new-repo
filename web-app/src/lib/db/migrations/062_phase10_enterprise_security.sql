-- Phase 10: Enterprise Security, Compliance & DevSecOps
-- Migration 062: New tables for security hardening

-- 10A: Secrets Management
CREATE TABLE IF NOT EXISTS secret_rotation_log (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    secret_name VARCHAR(255) NOT NULL,
    old_version VARCHAR(50),
    new_version VARCHAR(50) NOT NULL,
    rotated_by UUID REFERENCES users(id) ON DELETE SET NULL,
    hotel_id UUID REFERENCES hotels(id) ON DELETE CASCADE,
    rotated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'completed' CHECK (status IN ('completed', 'failed', 'rolled_back')),
    metadata JSONB DEFAULT '{}'::jsonb
);

CREATE TABLE IF NOT EXISTS secret_expiry_alerts (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    secret_name VARCHAR(255) NOT NULL,
    expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
    alert_sent_at TIMESTAMP WITH TIME ZONE,
    acknowledged_at TIMESTAMP WITH TIME ZONE,
    acknowledged_by UUID REFERENCES users(id) ON DELETE SET NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'acknowledged', 'resolved')),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
);

-- 10E: Authentication Hardening
CREATE TABLE IF NOT EXISTS password_history (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    password_hash VARCHAR(255) NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE TABLE IF NOT EXISTS device_fingerprints (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    fingerprint_hash VARCHAR(64) NOT NULL,
    device_name VARCHAR(255),
    device_type VARCHAR(50) DEFAULT 'unknown',
    user_agent TEXT,
    ip_address VARCHAR(45),
    first_seen_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    last_seen_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    is_trusted BOOLEAN NOT NULL DEFAULT FALSE,
    is_current BOOLEAN NOT NULL DEFAULT TRUE,
    CONSTRAINT unique_user_device UNIQUE (user_id, fingerprint_hash)
);

ALTER TABLE user_sessions ADD COLUMN IF NOT EXISTS device_fingerprint_hash VARCHAR(64);
ALTER TABLE user_sessions ADD COLUMN IF NOT EXISTS is_current BOOLEAN NOT NULL DEFAULT TRUE;

-- 10F: Authorization (ABAC)
CREATE TABLE IF NOT EXISTS abac_policies (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    policy_name VARCHAR(255) NOT NULL,
    resource_type VARCHAR(100) NOT NULL,
    action VARCHAR(50) NOT NULL,
    effect VARCHAR(10) NOT NULL DEFAULT 'deny' CHECK (effect IN ('allow', 'deny')),
    conditions JSONB NOT NULL DEFAULT '{}'::jsonb,
    priority INTEGER NOT NULL DEFAULT 100,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT unique_policy UNIQUE (policy_name, resource_type, action)
);

-- 10H: Bot Protection & Abuse Detection
CREATE TABLE IF NOT EXISTS abuse_reputation (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    ip_address VARCHAR(45) NOT NULL,
    fingerprint_hash VARCHAR(64),
    hotel_id UUID REFERENCES hotels(id) ON DELETE CASCADE,
    threat_score DECIMAL(5,2) NOT NULL DEFAULT 0.00,
    total_requests INTEGER NOT NULL DEFAULT 0,
    blocked_requests INTEGER NOT NULL DEFAULT 0,
    suspicious_requests INTEGER NOT NULL DEFAULT 0,
    first_seen_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    last_seen_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    last_blocked_at TIMESTAMP WITH TIME ZONE,
    is_blocklisted BOOLEAN NOT NULL DEFAULT FALSE,
    tags TEXT[] DEFAULT '{}',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_abuse_reputation_ip ON abuse_reputation(ip_address);
CREATE INDEX IF NOT EXISTS idx_abuse_reputation_score ON abuse_reputation(threat_score DESC);
CREATE INDEX IF NOT EXISTS idx_abuse_reputation_blocked ON abuse_reputation(is_blocklisted) WHERE is_blocklisted = TRUE;

CREATE TABLE IF NOT EXISTS captcha_challenges (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    challenge_token VARCHAR(64) NOT NULL UNIQUE,
    hotel_id UUID REFERENCES hotels(id) ON DELETE CASCADE,
    ip_address VARCHAR(45) NOT NULL,
    user_agent TEXT,
    solved BOOLEAN NOT NULL DEFAULT FALSE,
    expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_captcha_token ON captcha_challenges(challenge_token);
CREATE INDEX IF NOT EXISTS idx_captcha_ip ON captcha_challenges(ip_address);

-- 10I: Monitoring
CREATE TABLE IF NOT EXISTS security_alerts (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    hotel_id UUID REFERENCES hotels(id) ON DELETE CASCADE,
    alert_type VARCHAR(100) NOT NULL,
    severity VARCHAR(20) NOT NULL CHECK (severity IN ('info', 'low', 'medium', 'high', 'critical')),
    title VARCHAR(500) NOT NULL,
    description TEXT,
    source_ip VARCHAR(45),
    affected_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    affected_resource VARCHAR(500),
    metadata JSONB DEFAULT '{}'::jsonb,
    is_acknowledged BOOLEAN NOT NULL DEFAULT FALSE,
    acknowledged_by UUID REFERENCES users(id) ON DELETE SET NULL,
    acknowledged_at TIMESTAMP WITH TIME ZONE,
    is_resolved BOOLEAN NOT NULL DEFAULT FALSE,
    resolved_by UUID REFERENCES users(id) ON DELETE SET NULL,
    resolved_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_security_alerts_hotel ON security_alerts(hotel_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_security_alerts_type ON security_alerts(alert_type);
CREATE INDEX IF NOT EXISTS idx_security_alerts_severity ON security_alerts(severity);
CREATE INDEX IF NOT EXISTS idx_security_alerts_unresolved ON security_alerts(is_resolved) WHERE is_resolved = FALSE;

-- 10J: Runtime Protection
CREATE TABLE IF NOT EXISTS runtime_anomalies (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    hotel_id UUID REFERENCES hotels(id) ON DELETE CASCADE,
    anomaly_type VARCHAR(100) NOT NULL,
    severity VARCHAR(20) NOT NULL CHECK (severity IN ('info', 'low', 'medium', 'high', 'critical')),
    source VARCHAR(100) NOT NULL,
    description TEXT NOT NULL,
    metric_name VARCHAR(255),
    metric_value DECIMAL(20,4),
    threshold_value DECIMAL(20,4),
    deviation_percentage DECIMAL(10,2),
    ip_address VARCHAR(45),
    request_path VARCHAR(500),
    request_method VARCHAR(10),
    metadata JSONB DEFAULT '{}'::jsonb,
    is_processed BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_runtime_anomalies_type ON runtime_anomalies(anomaly_type, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_runtime_anomalies_hotel ON runtime_anomalies(hotel_id, created_at DESC);

-- 10K: Compliance
CREATE TABLE IF NOT EXISTS compliance_reports (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    hotel_id UUID REFERENCES hotels(id) ON DELETE CASCADE,
    framework VARCHAR(50) NOT NULL CHECK (framework IN ('soc2', 'iso27001', 'gdpr', 'pci_dss', 'owasp_asvs')),
    report_type VARCHAR(50) NOT NULL DEFAULT 'full',
    status VARCHAR(20) NOT NULL DEFAULT 'generating' CHECK (status IN ('generating', 'completed', 'failed')),
    summary JSONB DEFAULT '{}'::jsonb,
    findings JSONB DEFAULT '[]'::jsonb,
    score DECIMAL(5,2),
    generated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    completed_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
);

-- RLS for new tables
ALTER TABLE secret_rotation_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE secret_expiry_alerts ENABLE ROW LEVEL SECURITY;
ALTER TABLE password_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE device_fingerprints ENABLE ROW LEVEL SECURITY;
ALTER TABLE abac_policies ENABLE ROW LEVEL SECURITY;
ALTER TABLE abuse_reputation ENABLE ROW LEVEL SECURITY;
ALTER TABLE captcha_challenges ENABLE ROW LEVEL SECURITY;
ALTER TABLE security_alerts ENABLE ROW LEVEL SECURITY;
ALTER TABLE runtime_anomalies ENABLE ROW LEVEL SECURITY;
ALTER TABLE compliance_reports ENABLE ROW LEVEL SECURITY;

CREATE POLICY secret_rotation_log_isolation ON secret_rotation_log FOR ALL USING (hotel_id IS NULL OR hotel_id = NULLIF(current_setting('app.current_hotel_id', true), '')::UUID);
CREATE POLICY secret_expiry_alerts_isolation ON secret_expiry_alerts FOR ALL USING (true);
CREATE POLICY password_history_isolation ON password_history FOR ALL USING (user_id IN (SELECT id FROM users WHERE hotel_id = NULLIF(current_setting('app.current_hotel_id', true), '')::UUID));
CREATE POLICY device_fingerprints_isolation ON device_fingerprints FOR ALL USING (user_id IN (SELECT id FROM users WHERE hotel_id = NULLIF(current_setting('app.current_hotel_id', true), '')::UUID));
CREATE POLICY abac_policies_isolation ON abac_policies FOR ALL USING (true);
CREATE POLICY abuse_reputation_isolation ON abuse_reputation FOR ALL USING (hotel_id IS NULL OR hotel_id = NULLIF(current_setting('app.current_hotel_id', true), '')::UUID);
CREATE POLICY security_alerts_isolation ON security_alerts FOR ALL USING (hotel_id IS NULL OR hotel_id = NULLIF(current_setting('app.current_hotel_id', true), '')::UUID);
CREATE POLICY runtime_anomalies_isolation ON runtime_anomalies FOR ALL USING (hotel_id IS NULL OR hotel_id = NULLIF(current_setting('app.current_hotel_id', true), '')::UUID);
CREATE POLICY compliance_reports_isolation ON compliance_reports FOR ALL USING (hotel_id IS NULL OR hotel_id = NULLIF(current_setting('app.current_hotel_id', true), '')::UUID);
