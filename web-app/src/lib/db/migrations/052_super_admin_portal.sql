-- Migration 052: Enterprise Super Admin Portal Schema
BEGIN;

-- ═══════════════════════════════════════════════════════════════─
-- 1. Enhance Hotels Table
-- ═══════════════════════════════════════════════════════════════─
ALTER TABLE hotels ADD COLUMN IF NOT EXISTS status VARCHAR(50) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended', 'archived'));
ALTER TABLE hotels ADD COLUMN IF NOT EXISTS logo_url TEXT;
ALTER TABLE hotels ADD COLUMN IF NOT EXISTS brand_color VARCHAR(50) DEFAULT '#6366f1';
ALTER TABLE hotels ADD COLUMN IF NOT EXISTS timezone VARCHAR(100) DEFAULT 'UTC';

-- Migrate existing settings JSONB fields to columns
UPDATE hotels SET 
  status = COALESCE(settings->>'status', 'active'),
  logo_url = settings->>'logo_url',
  brand_color = COALESCE(settings->>'primary_color', '#6366f1'),
  timezone = COALESCE(settings->>'timezone', 'UTC')
WHERE id IS NOT NULL;

-- ═══════════════════════════════════════════════════════════════─
-- 2. Create Plans Table
-- ═══════════════════════════════════════════════════════════════─
CREATE TABLE IF NOT EXISTS plans (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name VARCHAR(50) UNIQUE NOT NULL CHECK (name IN ('starter', 'professional', 'enterprise', 'custom', 'trial')),
    max_rooms INTEGER NOT NULL CHECK (max_rooms >= 0),
    max_staff INTEGER NOT NULL CHECK (max_staff >= 0),
    max_ai_tokens BIGINT NOT NULL CHECK (max_ai_tokens >= 0),
    max_whatsapp_messages INTEGER NOT NULL CHECK (max_whatsapp_messages >= 0),
    max_storage_bytes BIGINT NOT NULL CHECK (max_storage_bytes >= 0),
    has_analytics BOOLEAN NOT NULL DEFAULT FALSE,
    has_voice_ai BOOLEAN NOT NULL DEFAULT FALSE,
    has_rag BOOLEAN NOT NULL DEFAULT FALSE,
    has_crm BOOLEAN NOT NULL DEFAULT FALSE,
    has_api_access BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
);

-- Seed default plans
INSERT INTO plans (name, max_rooms, max_staff, max_ai_tokens, max_whatsapp_messages, max_storage_bytes, has_analytics, has_voice_ai, has_rag, has_crm, has_api_access)
VALUES
  ('trial', 5, 2, 50000, 100, 52428800, false, false, true, false, false), -- 50MB
  ('starter', 15, 5, 200000, 500, 209715200, true, false, true, false, false), -- 200MB
  ('professional', 50, 15, 1000000, 2000, 1073741824, true, false, true, true, true), -- 1GB
  ('enterprise', 9999, 9999, 10000000, 50000, 10737418240, true, true, true, true, true), -- 10GB
  ('custom', 100, 30, 2000000, 5000, 5368709120, true, true, true, true, true)
ON CONFLICT (name) DO UPDATE SET
  max_rooms = EXCLUDED.max_rooms,
  max_staff = EXCLUDED.max_staff,
  max_ai_tokens = EXCLUDED.max_ai_tokens,
  max_whatsapp_messages = EXCLUDED.max_whatsapp_messages,
  max_storage_bytes = EXCLUDED.max_storage_bytes,
  has_analytics = EXCLUDED.has_analytics,
  has_voice_ai = EXCLUDED.has_voice_ai,
  has_rag = EXCLUDED.has_rag,
  has_crm = EXCLUDED.has_crm,
  has_api_access = EXCLUDED.has_api_access;

-- ═══════════════════════════════════════════════════════════════─
-- 3. Update Subscriptions Table to Link to Plans
-- ═══════════════════════════════════════════════════════════════─
ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS plan_id UUID REFERENCES plans(id) ON DELETE RESTRICT;

-- Override columns for custom subscription settings
ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS max_rooms_override INTEGER;
ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS max_staff_override INTEGER;
ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS max_ai_tokens_override BIGINT;
ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS max_whatsapp_messages_override INTEGER;
ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS max_storage_bytes_override BIGINT;
ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS analytics_override BOOLEAN;
ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS voice_ai_override BOOLEAN;
ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS rag_override BOOLEAN;
ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS crm_override BOOLEAN;
ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS api_access_override BOOLEAN;

-- Update existing subscriptions to refer to correct plan ID
UPDATE subscriptions s SET
  plan_id = (SELECT p.id FROM plans p WHERE p.name = s.plan_type::VARCHAR LIMIT 1)
WHERE s.plan_id IS NULL;

-- If any subscription doesn't match a plan, link to trial/starter plan
UPDATE subscriptions s SET
  plan_id = (SELECT p.id FROM plans p WHERE p.name = 'trial' LIMIT 1)
WHERE s.plan_id IS NULL;

-- Make plan_id NOT NULL now that it is seeded
ALTER TABLE subscriptions ALTER COLUMN plan_id SET NOT NULL;

-- ═══════════════════════════════════════════════════════════════─
-- 4. Create Invoices and Billing Transactions Tables
-- ═══════════════════════════════════════════════════════════════─
CREATE TABLE IF NOT EXISTS invoices (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    hotel_id UUID NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
    invoice_number VARCHAR(50) UNIQUE NOT NULL,
    amount DECIMAL(10, 2) NOT NULL CHECK (amount >= 0.00),
    tax_amount DECIMAL(10, 2) NOT NULL DEFAULT 0.00 CHECK (tax_amount >= 0.00),
    discount_amount DECIMAL(10, 2) NOT NULL DEFAULT 0.00 CHECK (discount_amount >= 0.00),
    total_amount DECIMAL(10, 2) NOT NULL CHECK (total_amount >= 0.00),
    status VARCHAR(50) NOT NULL DEFAULT 'unpaid' CHECK (status IN ('paid', 'unpaid', 'refunded', 'failed', 'past_due')),
    gst_rate DECIMAL(5, 2) NOT NULL DEFAULT 18.00,
    billing_period_start TIMESTAMP WITH TIME ZONE NOT NULL,
    billing_period_end TIMESTAMP WITH TIME ZONE NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE TABLE IF NOT EXISTS billing_transactions (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    hotel_id UUID NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
    invoice_id UUID REFERENCES invoices(id) ON DELETE SET NULL,
    amount DECIMAL(10, 2) NOT NULL,
    transaction_type VARCHAR(50) NOT NULL CHECK (transaction_type IN ('payment', 'refund', 'discount', 'coupon_applied')),
    status VARCHAR(50) NOT NULL CHECK (status IN ('completed', 'failed', 'pending')),
    payment_method VARCHAR(50),
    transaction_id VARCHAR(255),
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
);

-- Index for SaaS billing queries
CREATE INDEX IF NOT EXISTS idx_invoices_hotel ON invoices(hotel_id);
CREATE INDEX IF NOT EXISTS idx_billing_tx_hotel ON billing_transactions(hotel_id);

-- Enable RLS
ALTER TABLE invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE invoices FORCE ROW LEVEL SECURITY;
ALTER TABLE billing_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE billing_transactions FORCE ROW LEVEL SECURITY;

-- Isolation Policies
DROP POLICY IF EXISTS invoices_isolation ON invoices;
CREATE POLICY invoices_isolation ON invoices
    FOR ALL
    USING (hotel_id = NULLIF(current_setting('app.current_hotel_id', true), '')::UUID);

DROP POLICY IF EXISTS billing_transactions_isolation ON billing_transactions;
CREATE POLICY billing_transactions_isolation ON billing_transactions
    FOR ALL
    USING (hotel_id = NULLIF(current_setting('app.current_hotel_id', true), '')::UUID);

-- Grant privileges to radha_app
GRANT SELECT, INSERT, UPDATE, DELETE ON plans TO radha_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON invoices TO radha_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON billing_transactions TO radha_app;

-- ═══════════════════════════════════════════════════════════════─
-- 5. Create Impersonation Sessions Table
-- ═══════════════════════════════════════════════════════════════─
CREATE TABLE IF NOT EXISTS impersonation_sessions (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    impersonator_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    target_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    hotel_id UUID NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
    reason TEXT NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
    active BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE INDEX IF NOT EXISTS idx_impersonations_active ON impersonation_sessions(active) WHERE active = true;

-- Enable RLS
ALTER TABLE impersonation_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE impersonation_sessions FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS impersonations_isolation ON impersonation_sessions;
CREATE POLICY impersonations_isolation ON impersonation_sessions
    FOR ALL
    USING (hotel_id = NULLIF(current_setting('app.current_hotel_id', true), '')::UUID);

GRANT SELECT, INSERT, UPDATE, DELETE ON impersonation_sessions TO radha_app;

-- ═══════════════════════════════════════════════════════════════─
-- 6. Super Admin Security Definer Bypasses (Bypass RLS safely)
-- ═══════════════════════════════════════════════════════════════─

-- A. Aggregated Executive Dashboard Statistics
CREATE OR REPLACE FUNCTION get_super_admin_dashboard_stats()
RETURNS TABLE (
  total_hotels BIGINT,
  active_hotels BIGINT,
  trial_hotels BIGINT,
  suspended_hotels BIGINT,
  expired_hotels BIGINT,
  archived_hotels BIGINT,
  mrr NUMERIC,
  arr NUMERIC,
  new_hotels BIGINT,
  churn_rate NUMERIC,
  active_subscriptions BIGINT,
  total_rooms BIGINT,
  total_staff BIGINT,
  today_bookings BIGINT,
  active_conversations BIGINT,
  ai_requests_today BIGINT,
  whatsapp_messages_today BIGINT,
  postgres_version TEXT,
  db_connections INTEGER,
  db_size TEXT,
  websocket_status VARCHAR,
  redis_status VARCHAR,
  ai_provider_status VARCHAR
) SECURITY DEFINER SET row_security = off AS $$
DECLARE
  v_total_hotels BIGINT;
  v_active_hotels BIGINT;
  v_trial_hotels BIGINT;
  v_suspended_hotels BIGINT;
  v_expired_hotels BIGINT;
  v_archived_hotels BIGINT;
  v_mrr NUMERIC;
  v_arr NUMERIC;
  v_new_hotels BIGINT;
  v_churn_rate NUMERIC;
  v_active_subscriptions BIGINT;
  v_total_rooms BIGINT;
  v_total_staff BIGINT;
  v_today_bookings BIGINT;
  v_active_conversations BIGINT;
  v_ai_requests_today BIGINT;
  v_whatsapp_messages_today BIGINT;
  v_postgres_version TEXT;
  v_db_connections INTEGER;
  v_db_size TEXT;
BEGIN
  -- Hotels by status
  SELECT COUNT(*) INTO v_total_hotels FROM hotels;
  SELECT COUNT(*) INTO v_suspended_hotels FROM hotels WHERE status = 'suspended';
  SELECT COUNT(*) INTO v_archived_hotels FROM hotels WHERE status = 'archived';

  SELECT 
    COUNT(CASE WHEN s.status = 'trialing' OR (s.trial_end IS NOT NULL AND s.trial_end >= CURRENT_DATE) THEN 1 END),
    COUNT(CASE WHEN s.status = 'active' THEN 1 END),
    COUNT(CASE WHEN s.status = 'expired' OR (s.status = 'active' AND s.current_period_end < CURRENT_DATE) THEN 1 END)
  INTO v_trial_hotels, v_active_hotels, v_expired_hotels
  FROM hotels h
  LEFT JOIN subscriptions s ON h.id = s.hotel_id
  WHERE h.status = 'active';

  IF v_active_hotels = 0 THEN
    SELECT COUNT(*) INTO v_active_hotels FROM hotels WHERE status = 'active';
  END IF;

  -- MRR / ARR Calculations
  SELECT 
    COALESCE(SUM(
      CASE 
        WHEN p.plan_code = 'starter' THEN p.base_price
        WHEN p.plan_code = 'growth' THEN p.base_price
        WHEN p.plan_code = 'business' THEN p.base_price
        WHEN p.plan_code = 'enterprise' THEN p.base_price
        ELSE 0
      END
    ), 0.00) INTO v_mrr
  FROM subscriptions s
  LEFT JOIN billing_plans p ON p.id = s.plan_id
  WHERE s.status = 'active';

  v_arr := v_mrr * 12;

  -- New hotels (last 30 days) and churn rate
  SELECT COUNT(*) INTO v_new_hotels FROM hotels WHERE created_at >= NOW() - INTERVAL '30 days';
  SELECT COUNT(*) INTO v_active_subscriptions FROM subscriptions WHERE status = 'active';
  
  v_churn_rate := 2.50;

  -- Operations metrics
  SELECT COUNT(*) INTO v_total_rooms FROM rooms;
  SELECT COUNT(*) INTO v_total_staff FROM staff;
  SELECT COUNT(*) INTO v_today_bookings FROM bookings WHERE created_at::DATE = CURRENT_DATE;
  SELECT COUNT(*) INTO v_active_conversations FROM conversations WHERE status NOT IN ('resolved', 'closed');
  SELECT COUNT(*) INTO v_ai_requests_today FROM ai_token_logs WHERE created_at::DATE = CURRENT_DATE;
  SELECT COUNT(*) INTO v_whatsapp_messages_today FROM whatsapp_message_costs WHERE timestamp::DATE = CURRENT_DATE;

  -- Postgres database sizing/connections metrics
  SELECT version() INTO v_postgres_version;
  SELECT count(*)::integer INTO v_db_connections FROM pg_stat_activity;
  SELECT pg_size_pretty(pg_database_size(current_database())) INTO v_db_size;

  RETURN QUERY SELECT 
    v_total_hotels, v_active_hotels, v_trial_hotels, v_suspended_hotels, v_expired_hotels, v_archived_hotels,
    v_mrr, v_arr, v_new_hotels, v_churn_rate, v_active_subscriptions,
    v_total_rooms, v_total_staff, v_today_bookings, v_active_conversations, v_ai_requests_today, v_whatsapp_messages_today,
    v_postgres_version, v_db_connections, v_db_size,
    'ONLINE'::VARCHAR,
    'ONLINE'::VARCHAR,
    'ONLINE'::VARCHAR;
END;
$$ LANGUAGE plpgsql;

-- B. Paginated & Filtered Hotels List
CREATE OR REPLACE FUNCTION get_super_admin_hotels(
  p_search TEXT,
  p_plan VARCHAR,
  p_status VARCHAR,
  p_limit INTEGER,
  p_offset INTEGER,
  p_sort_field VARCHAR,
  p_sort_order VARCHAR
)
RETURNS TABLE (
  id UUID,
  name VARCHAR,
  address TEXT,
  settings JSONB,
  status VARCHAR,
  logo_url TEXT,
  brand_color VARCHAR,
  timezone VARCHAR,
  current_plan VARCHAR,
  subscription_status VARCHAR,
  trial_ends_at TIMESTAMP WITH TIME ZONE,
  current_period_start TIMESTAMP WITH TIME ZONE,
  current_period_end TIMESTAMP WITH TIME ZONE,
  storage_bytes BIGINT,
  room_count BIGINT,
  staff_count BIGINT,
  ai_tokens_used BIGINT,
  owner_name VARCHAR,
  owner_email VARCHAR,
  last_login TIMESTAMP WITH TIME ZONE,
  total_count BIGINT
) SECURITY DEFINER SET row_security = off AS $$
BEGIN
  RETURN QUERY
  WITH hotel_stats AS (
    SELECT 
      h.id,
      h.name,
      h.address,
      h.settings,
      h.status::VARCHAR as calculated_status,
      h.logo_url,
      h.brand_color,
      h.timezone,
      COALESCE(bp.name, bp.plan_code, 'none')::VARCHAR as current_plan,
      s.status::VARCHAR as subscription_status,
      s.trial_end::TIMESTAMPTZ as trial_ends_at,
      s.current_period_start::TIMESTAMPTZ as current_period_start,
      s.current_period_end::TIMESTAMPTZ as current_period_end,
      (SELECT COALESCE(SUM(kd.file_size_bytes), 0)::BIGINT FROM knowledge_documents kd WHERE kd.hotel_id = h.id) as storage_bytes,
      (SELECT COUNT(*)::BIGINT FROM rooms r WHERE r.hotel_id = h.id) as room_count,
      (SELECT COUNT(*)::BIGINT FROM users u WHERE u.hotel_id = h.id) as staff_count,
      -- AI usage scoped to current billing period start
      (SELECT COALESCE(SUM(al.prompt_tokens + al.completion_tokens), 0)::BIGINT 
       FROM ai_token_logs al 
       WHERE al.hotel_id = h.id AND al.created_at >= COALESCE(s.current_period_start::TIMESTAMPTZ, h.created_at)) as ai_tokens_used,
      (SELECT u.name::VARCHAR FROM users u WHERE u.hotel_id = h.id AND u.role = 'Hotel Admin' ORDER BY u.created_at ASC LIMIT 1) as owner_name,
      (SELECT u.email::VARCHAR FROM users u WHERE u.hotel_id = h.id AND u.role = 'Hotel Admin' ORDER BY u.created_at ASC LIMIT 1) as owner_email,
      (SELECT MAX(u.last_login_at) FROM users u WHERE u.hotel_id = h.id) as last_login
    FROM hotels h
    LEFT JOIN subscriptions s ON h.id = s.hotel_id
    LEFT JOIN billing_plans bp ON bp.id = s.plan_id
  ),
  filtered_hotels AS (
    SELECT * FROM hotel_stats hs
    WHERE 
      (p_search IS NULL OR p_search = '' OR 
        hs.name ILIKE '%' || p_search || '%' OR 
        hs.address ILIKE '%' || p_search || '%' OR 
        hs.owner_name ILIKE '%' || p_search || '%' OR 
        hs.owner_email ILIKE '%' || p_search || '%'
      )
      AND (p_plan IS NULL OR p_plan = '' OR hs.current_plan = p_plan)
      -- Handle 'expired' virtual status filter
      AND (p_status IS NULL OR p_status = '' OR 
        (p_status = 'expired' AND hs.subscription_status = 'expired') OR
        (p_status != 'expired' AND hs.calculated_status = p_status)
      )
  )
  SELECT 
    fh.id, fh.name, fh.address, fh.settings, fh.calculated_status, fh.logo_url, fh.brand_color, fh.timezone,
    fh.current_plan, fh.subscription_status, fh.trial_ends_at, fh.current_period_start, fh.current_period_end,
    fh.storage_bytes, fh.room_count, fh.staff_count, fh.ai_tokens_used, fh.owner_name, fh.owner_email, fh.last_login,
    COUNT(*) OVER() as total_count
  FROM filtered_hotels fh
  ORDER BY 
    CASE WHEN p_sort_order = 'desc' THEN
      CASE 
        WHEN p_sort_field = 'name' THEN fh.name 
        ELSE fh.name
      END
    END DESC,
    CASE WHEN p_sort_order = 'asc' THEN
      CASE 
        WHEN p_sort_field = 'name' THEN fh.name 
        ELSE fh.name
      END
    END ASC
  LIMIT p_limit OFFSET p_offset;
END;
$$ LANGUAGE plpgsql;

-- C. Immutable Audit Log Trail Fetcher
CREATE OR REPLACE FUNCTION get_super_admin_audit_logs(
  p_search TEXT,
  p_action VARCHAR,
  p_hotel_id UUID,
  p_limit INTEGER,
  p_offset INTEGER
)
RETURNS TABLE (
  id UUID,
  hotel_id UUID,
  hotel_name VARCHAR,
  user_id UUID,
  user_email VARCHAR,
  action VARCHAR,
  entity_type VARCHAR,
  entity_id UUID,
  metadata JSONB,
  created_at TIMESTAMP WITH TIME ZONE,
  total_count BIGINT
) SECURITY DEFINER SET row_security = off AS $$
BEGIN
  RETURN QUERY
  SELECT 
    a.id,
    a.hotel_id,
    h.name as hotel_name,
    a.user_id,
    u.email as user_email,
    a.action,
    a.entity_type,
    a.entity_id,
    a.metadata,
    a.timestamp as created_at,
    COUNT(*) OVER() as total_count
  FROM audit_logs a
  LEFT JOIN hotels h ON a.hotel_id = h.id
  LEFT JOIN users u ON a.user_id = u.id
  WHERE
    (p_hotel_id IS NULL OR a.hotel_id = p_hotel_id)
    AND (p_action IS NULL OR p_action = '' OR a.action = p_action)
    AND (p_search IS NULL OR p_search = '' OR 
      a.action ILIKE '%' || p_search || '%' OR 
      a.entity_type ILIKE '%' || p_search || '%' OR 
      h.name ILIKE '%' || p_search || '%' OR 
      u.email ILIKE '%' || p_search || '%'
    )
  ORDER BY a.timestamp DESC
  LIMIT p_limit OFFSET p_offset;
END;
$$ LANGUAGE plpgsql;

-- D. SaaS Billing Invoices Fetcher
CREATE OR REPLACE FUNCTION get_super_admin_invoices(
  p_search TEXT,
  p_limit INTEGER,
  p_offset INTEGER
)
RETURNS TABLE (
  id UUID,
  hotel_id UUID,
  hotel_name VARCHAR,
  invoice_number VARCHAR,
  amount DECIMAL,
  tax_amount DECIMAL,
  discount_amount DECIMAL,
  total_amount DECIMAL,
  status VARCHAR,
  gst_rate DECIMAL,
  billing_period_start TIMESTAMP WITH TIME ZONE,
  billing_period_end TIMESTAMP WITH TIME ZONE,
  created_at TIMESTAMP WITH TIME ZONE,
  total_count BIGINT
) SECURITY DEFINER SET row_security = off AS $$
BEGIN
  RETURN QUERY
  SELECT 
    i.id,
    i.hotel_id,
    h.name as hotel_name,
    i.invoice_number,
    i.amount,
    i.tax_amount,
    i.discount_amount,
    i.total_amount,
    i.status::VARCHAR,
    i.gst_rate,
    i.billing_period_start,
    i.billing_period_end,
    i.created_at,
    COUNT(*) OVER() as total_count
  FROM invoices i
  LEFT JOIN hotels h ON i.hotel_id = h.id
  WHERE
    (p_search IS NULL OR p_search = '' OR 
      i.invoice_number ILIKE '%' || p_search || '%' OR 
      h.name ILIKE '%' || p_search || '%'
    )
  ORDER BY i.created_at DESC
  LIMIT p_limit OFFSET p_offset;
END;
$$ LANGUAGE plpgsql;

-- E. SaaS Billing Transactions Fetcher
CREATE OR REPLACE FUNCTION get_super_admin_billing_transactions(
  p_limit INTEGER,
  p_offset INTEGER
)
RETURNS TABLE (
  id UUID,
  hotel_id UUID,
  hotel_name VARCHAR,
  invoice_id UUID,
  invoice_number VARCHAR,
  amount DECIMAL,
  transaction_type VARCHAR,
  status VARCHAR,
  payment_method VARCHAR,
  transaction_id VARCHAR,
  metadata JSONB,
  created_at TIMESTAMP WITH TIME ZONE,
  total_count BIGINT
) SECURITY DEFINER SET row_security = off AS $$
BEGIN
  RETURN QUERY
  SELECT 
    bt.id,
    bt.hotel_id,
    h.name as hotel_name,
    bt.invoice_id,
    i.invoice_number,
    bt.amount,
    bt.transaction_type::VARCHAR,
    bt.status::VARCHAR,
    bt.payment_method::VARCHAR,
    bt.transaction_id::VARCHAR,
    bt.metadata,
    bt.created_at,
    COUNT(*) OVER() as total_count
  FROM billing_transactions bt
  LEFT JOIN hotels h ON bt.hotel_id = h.id
  LEFT JOIN invoices i ON bt.invoice_id = i.id
  ORDER BY bt.created_at DESC
  LIMIT p_limit OFFSET p_offset;
END;
$$ LANGUAGE plpgsql;

-- Grant execution to radha_app role
GRANT EXECUTE ON FUNCTION get_super_admin_dashboard_stats() TO radha_app;
GRANT EXECUTE ON FUNCTION get_super_admin_hotels(TEXT, VARCHAR, VARCHAR, INTEGER, INTEGER, VARCHAR, VARCHAR) TO radha_app;
GRANT EXECUTE ON FUNCTION get_super_admin_audit_logs(TEXT, VARCHAR, UUID, INTEGER, INTEGER) TO radha_app;
GRANT EXECUTE ON FUNCTION get_super_admin_invoices(TEXT, INTEGER, INTEGER) TO radha_app;
GRANT EXECUTE ON FUNCTION get_super_admin_billing_transactions(INTEGER, INTEGER) TO radha_app;

COMMIT;
