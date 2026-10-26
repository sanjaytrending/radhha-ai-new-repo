-- ==============================================================================
-- Migration 074: Comprehensive Migration Hardening & Idempotency Fixes
-- Safe to run on both fresh databases and pre-existing production databases
-- ==============================================================================

BEGIN;

-- -- 1. Roles & Permissions Initialization -------------------------------------
DO $$ 
BEGIN
  IF (SELECT count(*) FROM pg_roles WHERE rolname = 'service_role') = 0 THEN
    CREATE ROLE service_role NOLOGIN;
  END IF;
  IF (SELECT count(*) FROM pg_roles WHERE rolname = 'authenticated') = 0 THEN
    CREATE ROLE authenticated NOLOGIN;
  END IF;
  IF (SELECT count(*) FROM pg_roles WHERE rolname = 'anon') = 0 THEN
    CREATE ROLE anon NOLOGIN;
  END IF;
  IF (SELECT count(*) FROM pg_roles WHERE rolname = 'radha_app') = 0 THEN
    CREATE ROLE radha_app NOLOGIN;
  END IF;
END $$;

-- 2. Missing Core Tables & Columns --------------------------------------------
CREATE TABLE IF NOT EXISTS background_jobs (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    hotel_id UUID REFERENCES hotels(id) ON DELETE CASCADE,
    queue_name VARCHAR(100) NOT NULL DEFAULT 'default',
    job_type VARCHAR(100) NOT NULL,
    payload JSONB NOT NULL DEFAULT '{}'::jsonb,
    status VARCHAR(50) NOT NULL DEFAULT 'pending',
    attempts INTEGER NOT NULL DEFAULT 0,
    max_attempts INTEGER NOT NULL DEFAULT 3,
    error TEXT,
    last_error TEXT,
    run_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
);

ALTER TABLE background_jobs ADD COLUMN IF NOT EXISTS error TEXT;
ALTER TABLE background_jobs ADD COLUMN IF NOT EXISTS hotel_id UUID REFERENCES hotels(id) ON DELETE CASCADE;

ALTER TABLE payments ADD COLUMN IF NOT EXISTS razorpay_order_id VARCHAR(255);
ALTER TABLE payments ADD COLUMN IF NOT EXISTS razorpay_payment_id VARCHAR(255);
ALTER TABLE payments ADD COLUMN IF NOT EXISTS razorpay_signature VARCHAR(255);

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'invoices') THEN
    ALTER TABLE invoices ADD COLUMN IF NOT EXISTS due_date TIMESTAMP WITH TIME ZONE;
    ALTER TABLE invoices ADD COLUMN IF NOT EXISTS currency VARCHAR(10) DEFAULT 'USD';
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'subscriptions') THEN
    ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS agency_id UUID REFERENCES agencies(id) ON DELETE CASCADE;
  END IF;
END $$;

-- 3. Seed Role Permissions (Idempotent) ---------------------------------------
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'role_permissions') THEN
    INSERT INTO role_permissions (role_slug, resource, action, effect) VALUES
        ('master_admin', '*', '*', 'allow'),
        ('platform_admin', 'agencies', 'manage', 'allow'),
        ('platform_admin', 'hotels', 'manage', 'allow'),
        ('platform_admin', 'users', 'manage', 'allow'),
        ('platform_admin', 'billing', 'manage', 'allow'),
        ('platform_admin', 'system', 'manage', 'allow'),
        ('platform_admin', 'analytics', 'read', 'allow'),
        ('agency_owner', 'agency', 'manage', 'allow'),
        ('agency_owner', 'agency.billing', 'manage', 'allow'),
        ('agency_owner', 'agency.team', 'manage', 'allow'),
        ('agency_owner', 'agency.hotels', 'manage', 'allow'),
        ('agency_owner', 'agency.settings', 'manage', 'allow'),
        ('agency_owner', 'agency.analytics', 'read', 'allow'),
        ('hotel_admin', 'hotel.settings', 'manage', 'allow'),
        ('hotel_admin', 'hotel.staff', 'manage', 'allow'),
        ('hotel_admin', 'hotel.bookings', 'manage', 'allow'),
        ('hotel_admin', 'hotel.guests', 'manage', 'allow'),
        ('hotel_admin', 'hotel.rooms', 'manage', 'allow'),
        ('hotel_admin', 'hotel.reports', 'read', 'allow'),
        ('hotel_admin', 'hotel.billing', 'read', 'allow')
    ON CONFLICT (role_slug, resource, action) DO NOTHING;
  END IF;
END $$;

-- 4. RLS & Security Policies Hardening ----------------------------------------
DO $$
DECLARE
  t text;
  tables text[] := ARRAY[
    'abac_policies', 'billing_plans', 'broadcast_recipients', 'broadcasts',
    'captcha_challenges', 'channel_webhook_events', 'code_scan_findings', 'code_scans',
    'coupon_definitions', 'document_chunks', 'email_verification_tokens', 'feature_flags',
    'hotel_feature_overrides', 'hotels', 'password_reset_tokens', 'plans',
    'platform_alerts', 'scheduled_tasks', 'schema_migrations', 'secret_expiry_alerts',
    'support_ticket_attachments', 'support_ticket_messages'
  ];
BEGIN
  FOREACH t IN ARRAY tables LOOP
    IF to_regclass('public.' || quote_ident(t)) IS NOT NULL THEN
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', t || '_service_write_policy', t);
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', t || '_service_access', t);
      EXECUTE format('CREATE POLICY %I ON public.%I FOR ALL TO service_role USING (true) WITH CHECK (true)', t || '_service_access', t);
    END IF;
  END LOOP;
END $$;

-- Security events policies
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'security_events') THEN
    DROP POLICY IF EXISTS security_events_select_update ON security_events;
    DROP POLICY IF EXISTS security_events_insert ON security_events;
    DROP POLICY IF EXISTS security_events_update ON security_events;

    CREATE POLICY security_events_select_update ON security_events
        FOR SELECT
        USING (hotel_id IS NULL OR hotel_id = (SELECT NULLIF(current_setting('app.current_hotel_id', true), '')::UUID));

    CREATE POLICY security_events_insert ON security_events
        FOR INSERT
        WITH CHECK (
            hotel_id IS NULL
            OR hotel_id = (SELECT NULLIF(current_setting('app.current_hotel_id', true), '')::UUID)
        );

    CREATE POLICY security_events_update ON security_events
        FOR UPDATE
        USING (hotel_id IS NULL OR hotel_id = (SELECT NULLIF(current_setting('app.current_hotel_id', true), '')::UUID));
  END IF;
END $$;

-- Safe isolation policies for optional knowledge / logging tables
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'search_log') THEN
    EXECUTE 'DROP POLICY IF EXISTS search_log_isolation_policy ON search_log';
    EXECUTE 'CREATE POLICY search_log_isolation_policy ON search_log
        FOR ALL
        USING (hotel_id = (SELECT NULLIF(current_setting(''app.current_hotel_id'', true), '''')::UUID))
        WITH CHECK (hotel_id = (SELECT NULLIF(current_setting(''app.current_hotel_id'', true), '''')::UUID))';
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'knowledge_document_versions') THEN
    EXECUTE 'DROP POLICY IF EXISTS doc_versions_isolation_policy ON knowledge_document_versions';
    EXECUTE 'CREATE POLICY doc_versions_isolation_policy ON knowledge_document_versions
        FOR ALL
        USING (hotel_id = (SELECT NULLIF(current_setting(''app.current_hotel_id'', true), '''')::UUID))
        WITH CHECK (hotel_id = (SELECT NULLIF(current_setting(''app.current_hotel_id'', true), '''')::UUID))';
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'document_chunks') THEN
    EXECUTE 'DROP POLICY IF EXISTS document_chunks_isolation ON document_chunks';
    EXECUTE 'CREATE POLICY document_chunks_isolation ON document_chunks
        FOR ALL
        USING (hotel_id = (SELECT NULLIF(current_setting(''app.current_hotel_id'', true), '''')::UUID))';
  END IF;
END $$;

-- 5. Vector Index Guard -------------------------------------------------------
DO $$ BEGIN
    IF EXISTS (SELECT 1 FROM pg_am WHERE amname = 'ivfflat') THEN
        BEGIN
            ALTER TABLE embeddings ALTER COLUMN embedding TYPE vector(1536);
            CREATE INDEX IF NOT EXISTS idx_embeddings_vector
              ON embeddings USING ivfflat (embedding vector_cosine_ops)
              WITH (lists = 50);
        EXCEPTION WHEN OTHERS THEN
            RAISE NOTICE 'ivfflat index creation skipped: %', SQLERRM;
        END;
    END IF;
END $$;

COMMIT;
