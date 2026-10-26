-- JJ NEXUS — Production Database Initialization
-- PostgreSQL 16 + pgvector

-- 1. Extensions
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
DO $$ BEGIN
    CREATE EXTENSION IF NOT EXISTS "vector";
EXCEPTION WHEN OTHERS THEN
    RAISE NOTICE 'pgvector extension not installed in environment, using domain fallback if present.';
    IF (SELECT count(*) FROM pg_type WHERE typname = 'vector') = 0 THEN
        EXECUTE 'CREATE DOMAIN vector AS double precision[]';
    END IF;
END $$;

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

-- 2. Tables

CREATE TABLE IF NOT EXISTS hotels (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name VARCHAR(255) NOT NULL,
    address TEXT,
    settings JSONB NOT NULL DEFAULT '{}'::jsonb,
    model_config JSONB NOT NULL DEFAULT '{"provider": "gemini", "model": "gemini-2.5-pro"}'::jsonb,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE TABLE IF NOT EXISTS users (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    email VARCHAR(255) UNIQUE NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    role VARCHAR(50) NOT NULL CHECK (role IN ('Super Admin', 'Hotel Admin', 'Manager', 'Receptionist', 'Staff')),
    hotel_id UUID REFERENCES hotels(id) ON DELETE CASCADE,
    password_changed_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE TABLE IF NOT EXISTS staff (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID UNIQUE NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    hotel_id UUID NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
    status VARCHAR(50) NOT NULL DEFAULT 'offline' CHECK (status IN ('online', 'offline')),
    last_seen TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    active_conversation_count INTEGER NOT NULL DEFAULT 0 CHECK (active_conversation_count >= 0),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE TABLE IF NOT EXISTS guests (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    hotel_id UUID NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
    name VARCHAR(255) NOT NULL,
    email VARCHAR(255),
    phone VARCHAR(50),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT unique_hotel_guest_phone UNIQUE (hotel_id, phone)
);

CREATE TABLE IF NOT EXISTS conversations (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    hotel_id UUID NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
    guest_id UUID NOT NULL REFERENCES guests(id) ON DELETE CASCADE,
    responder_mode VARCHAR(50) NOT NULL DEFAULT 'ai' CHECK (responder_mode IN ('ai', 'human')),
    status VARCHAR(50) NOT NULL DEFAULT 'new' CHECK (status IN (
        'new', 'active', 'waiting_for_guest', 'waiting_for_staff',
        'ai_handling', 'human_handling', 'resolved', 'closed'
    )),
    escalation_status VARCHAR(50) NOT NULL DEFAULT 'none' CHECK (escalation_status IN ('none', 'pending', 'escalated')),
    escalation_reason TEXT,
    assigned_staff_id UUID REFERENCES users(id) ON DELETE SET NULL,
    platform VARCHAR(50) NOT NULL DEFAULT 'webchat' CHECK (platform IN ('webchat', 'whatsapp')),
    last_guest_message_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE TABLE IF NOT EXISTS messages (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    conversation_id UUID NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
    sender_type VARCHAR(50) NOT NULL CHECK (sender_type IN ('guest', 'staff', 'ai')),
    sender_name VARCHAR(255) NOT NULL,
    message TEXT NOT NULL,
    media_url TEXT,
    delivery_status VARCHAR(50) NOT NULL DEFAULT 'sent' CHECK (delivery_status IN ('queued', 'sent', 'delivered', 'read', 'failed')),
    message_uuid VARCHAR(255) UNIQUE,
    idempotency_key VARCHAR(255) UNIQUE,
    timestamp TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    meta JSONB NOT NULL DEFAULT '{}'::jsonb
);

CREATE TABLE IF NOT EXISTS room_types (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    hotel_id UUID NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
    name VARCHAR(255) NOT NULL,
    description TEXT,
    capacity INTEGER NOT NULL CHECK (capacity > 0),
    base_price DECIMAL(10, 2) NOT NULL CHECK (base_price >= 0.00)
);

CREATE TABLE IF NOT EXISTS rooms (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    hotel_id UUID NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
    room_number VARCHAR(50) NOT NULL,
    room_type_id UUID NOT NULL REFERENCES room_types(id) ON DELETE CASCADE,
    status VARCHAR(50) NOT NULL DEFAULT 'available' CHECK (status IN ('available', 'occupied', 'maintenance')),
    CONSTRAINT unique_hotel_room UNIQUE (hotel_id, room_number)
);

CREATE TABLE IF NOT EXISTS bookings (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    hotel_id UUID NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
    guest_id UUID NOT NULL REFERENCES guests(id) ON DELETE CASCADE,
    room_id UUID NOT NULL REFERENCES rooms(id) ON DELETE RESTRICT,
    booking_reference VARCHAR(50) UNIQUE NOT NULL,
    check_in DATE NOT NULL,
    check_out DATE NOT NULL,
    status VARCHAR(50) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'confirmed', 'checked_in', 'checked_out', 'cancelled', 'no_show')),
    subtotal DECIMAL(10, 2) NOT NULL CHECK (subtotal >= 0.00),
    tax_amount DECIMAL(10, 2) NOT NULL DEFAULT 0.00 CHECK (tax_amount >= 0.00),
    discount_amount DECIMAL(10, 2) NOT NULL DEFAULT 0.00 CHECK (discount_amount >= 0.00),
    total_amount DECIMAL(10, 2) NOT NULL CHECK (total_amount >= 0.00),
    payment_status VARCHAR(50) NOT NULL DEFAULT 'pending' CHECK (payment_status IN ('pending', 'paid', 'partially_refunded', 'refunded', 'failed')),
    source VARCHAR(50) NOT NULL DEFAULT 'staff' CHECK (source IN ('website', 'whatsapp', 'staff', 'walk_in', 'phone_call', 'ota')),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT check_dates CHECK (check_out > check_in)
);

CREATE TABLE IF NOT EXISTS payments (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    hotel_id UUID NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
    booking_id UUID NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
    guest_id UUID REFERENCES guests(id) ON DELETE SET NULL,
    razorpay_order_id TEXT UNIQUE,
    razorpay_payment_id TEXT UNIQUE,
    razorpay_signature TEXT,
    amount DECIMAL(10, 2) NOT NULL CHECK (amount >= 0.00),
    status VARCHAR(50) NOT NULL DEFAULT 'pending',
    payment_method VARCHAR(50),
    transaction_id VARCHAR(255),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE TABLE IF NOT EXISTS knowledge_documents (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    hotel_id UUID NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
    title VARCHAR(255) NOT NULL,
    content TEXT NOT NULL,
    type VARCHAR(50) NOT NULL CHECK (type IN ('pdf', 'menu', 'policy', 'sop')),
    file_url TEXT NOT NULL,
    version INTEGER NOT NULL DEFAULT 1 CHECK (version > 0),
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    uploaded_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE TABLE IF NOT EXISTS embeddings (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    hotel_id UUID NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
    document_id UUID NOT NULL REFERENCES knowledge_documents(id) ON DELETE CASCADE,
    document_name VARCHAR(255) NOT NULL,
    chunk_index INTEGER NOT NULL CHECK (chunk_index >= 0),
    content TEXT NOT NULL,
    embedding vector NOT NULL,
    source_type VARCHAR(50) NOT NULL CHECK (source_type IN ('pdf', 'menu', 'policy', 'sop')),
    uploaded_by UUID REFERENCES users(id) ON DELETE SET NULL,
    version INTEGER NOT NULL DEFAULT 1 CHECK (version > 0),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE TABLE IF NOT EXISTS notifications (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    hotel_id UUID NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
    user_id UUID REFERENCES users(id) ON DELETE CASCADE,
    message TEXT NOT NULL,
    type VARCHAR(50) NOT NULL CHECK (type IN ('takeover_request', 'new_booking', 'user_alert', 'escalation')),
    read BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE TABLE IF NOT EXISTS analytics (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    hotel_id UUID NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
    metric_name VARCHAR(100) NOT NULL,
    metric_value DECIMAL(18, 4) NOT NULL,
    recorded_date DATE NOT NULL,
    CONSTRAINT unique_hotel_metric_date UNIQUE (hotel_id, metric_name, recorded_date)
);

CREATE TABLE IF NOT EXISTS handover_logs (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    conversation_id UUID NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
    staff_id UUID REFERENCES users(id) ON DELETE SET NULL,
    target_staff_id UUID REFERENCES users(id) ON DELETE SET NULL,
    event_type VARCHAR(50) NOT NULL CHECK (event_type IN ('takeover', 'return_to_ai', 'transfer')),
    handover_reason VARCHAR(100) NOT NULL DEFAULT 'manual_takeover' CHECK (handover_reason IN (
        'guest_requested_human', 'negative_sentiment', 'booking_issue',
        'payment_issue', 'vip_guest', 'manual_takeover'
    )),
    start_time TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    end_time TIMESTAMP WITH TIME ZONE,
    duration INTEGER,
    resolution_status VARCHAR(50) CHECK (resolution_status IN ('escalated', 'resolved', 'returned_to_ai', 'transferred')),
    timestamp TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE TABLE IF NOT EXISTS audit_logs (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    hotel_id UUID NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
    user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    action VARCHAR(100) NOT NULL,
    entity_type VARCHAR(100) NOT NULL,
    entity_id UUID NOT NULL,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    timestamp TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE TABLE IF NOT EXISTS ai_token_logs (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    hotel_id UUID NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
    conversation_id UUID NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
    message_id UUID REFERENCES messages(id) ON DELETE SET NULL,
    provider VARCHAR(50) NOT NULL CHECK (provider IN ('openai', 'gemini')),
    model_name VARCHAR(100) NOT NULL,
    prompt_tokens INTEGER NOT NULL CHECK (prompt_tokens >= 0),
    completion_tokens INTEGER NOT NULL CHECK (completion_tokens >= 0),
    cost DECIMAL(10, 6) NOT NULL CHECK (cost >= 0.000000),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE TABLE IF NOT EXISTS whatsapp_templates (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    hotel_id UUID NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
    name VARCHAR(100) NOT NULL,
    language VARCHAR(50) NOT NULL DEFAULT 'en_US',
    category VARCHAR(100) NOT NULL CHECK (category IN ('UTILITY', 'MARKETING', 'AUTHENTICATION')),
    components JSONB NOT NULL DEFAULT '[]'::jsonb,
    status VARCHAR(50) NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED')),
    meta_template_id VARCHAR(255),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT unique_hotel_template_name UNIQUE (hotel_id, name, language)
);

CREATE TABLE IF NOT EXISTS whatsapp_accounts (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    hotel_id UUID NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
    phone_number_id VARCHAR(255) UNIQUE NOT NULL,
    waba_id VARCHAR(255),
    phone_number VARCHAR(50) NOT NULL,
    display_name VARCHAR(255),
    verify_token VARCHAR(255) NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE TABLE IF NOT EXISTS whatsapp_message_costs (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    hotel_id UUID NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
    conversation_id UUID NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
    message_id UUID REFERENCES messages(id) ON DELETE SET NULL,
    message_type VARCHAR(50) NOT NULL CHECK (message_type IN ('text', 'template', 'media', 'audio')),
    direction VARCHAR(50) NOT NULL CHECK (direction IN ('inbound', 'outbound')),
    category VARCHAR(50) NOT NULL CHECK (category IN ('marketing', 'utility', 'authentication', 'service')),
    cost DECIMAL(10, 4) NOT NULL CHECK (cost >= 0.0000),
    timestamp TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE TABLE IF NOT EXISTS room_blocks (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    hotel_id UUID NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
    room_id UUID NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
    block_type VARCHAR(50) NOT NULL CHECK (block_type IN ('maintenance', 'cleaning', 'vip_hold', 'internal_use')),
    start_time TIMESTAMP WITH TIME ZONE NOT NULL,
    end_time TIMESTAMP WITH TIME ZONE NOT NULL,
    reason TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT check_block_dates CHECK (end_time > start_time)
);

CREATE TABLE IF NOT EXISTS booking_history (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    hotel_id UUID NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
    booking_id UUID NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
    user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    previous_status VARCHAR(50) CHECK (previous_status IN ('pending', 'confirmed', 'checked_in', 'checked_out', 'cancelled', 'no_show')),
    new_status VARCHAR(50) CHECK (new_status IN ('pending', 'confirmed', 'checked_in', 'checked_out', 'cancelled', 'no_show')),
    changes JSONB NOT NULL DEFAULT '{}'::jsonb,
    timestamp TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE TABLE IF NOT EXISTS analytics_events (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    hotel_id UUID NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
    event_name VARCHAR(100) NOT NULL,
    entity_type VARCHAR(100),
    entity_id UUID,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    timestamp TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE TABLE IF NOT EXISTS whatsapp_webhook_replay (
    webhook_message_id VARCHAR(255) PRIMARY KEY,
    hotel_id UUID NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
    received_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE TABLE IF NOT EXISTS background_jobs (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    hotel_id UUID REFERENCES hotels(id) ON DELETE CASCADE,
    job_type VARCHAR(100) NOT NULL,
    payload JSONB NOT NULL DEFAULT '{}'::jsonb,
    status VARCHAR(50) NOT NULL DEFAULT 'queued',
    result JSONB,
    error_message TEXT,
    attempts INTEGER NOT NULL DEFAULT 0,
    max_attempts INTEGER NOT NULL DEFAULT 3,
    scheduled_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    started_at TIMESTAMP WITH TIME ZONE,
    completed_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
);

-- 3. Indexes

CREATE INDEX IF NOT EXISTS idx_users_hotel ON users(hotel_id);
CREATE INDEX IF NOT EXISTS idx_guests_hotel ON guests(hotel_id);
CREATE INDEX IF NOT EXISTS idx_conversations_hotel ON conversations(hotel_id);
CREATE INDEX IF NOT EXISTS idx_rooms_hotel ON rooms(hotel_id);
CREATE INDEX IF NOT EXISTS idx_bookings_hotel ON bookings(hotel_id);
CREATE INDEX IF NOT EXISTS idx_payments_hotel ON payments(hotel_id);
CREATE INDEX IF NOT EXISTS idx_knowledge_docs_hotel ON knowledge_documents(hotel_id);
CREATE INDEX IF NOT EXISTS idx_embeddings_hotel ON embeddings(hotel_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_hotel ON audit_logs(hotel_id);
CREATE INDEX IF NOT EXISTS idx_ai_token_logs_hotel ON ai_token_logs(hotel_id);
CREATE INDEX IF NOT EXISTS idx_whatsapp_templates_hotel ON whatsapp_templates(hotel_id);
CREATE INDEX IF NOT EXISTS idx_whatsapp_accounts_hotel ON whatsapp_accounts(hotel_id);
CREATE INDEX IF NOT EXISTS idx_whatsapp_message_costs_hotel ON whatsapp_message_costs(hotel_id);
CREATE INDEX IF NOT EXISTS idx_room_blocks_hotel ON room_blocks(hotel_id);
CREATE INDEX IF NOT EXISTS idx_booking_history_hotel ON booking_history(hotel_id);
CREATE INDEX IF NOT EXISTS idx_analytics_events_hotel ON analytics_events(hotel_id);
CREATE INDEX IF NOT EXISTS idx_whatsapp_webhook_replay_hotel ON whatsapp_webhook_replay(hotel_id);

CREATE INDEX IF NOT EXISTS idx_messages_conversation ON messages(conversation_id);
CREATE INDEX IF NOT EXISTS idx_bookings_dates ON bookings(check_in, check_out);
CREATE INDEX IF NOT EXISTS idx_bookings_reference ON bookings(booking_reference);
CREATE INDEX IF NOT EXISTS idx_conversations_escalation ON conversations(escalation_status);

DO $$ BEGIN
    NULL;
    CREATE INDEX IF NOT EXISTS idx_embeddings_vector ON embeddings USING hnsw (embedding vector_cosine_ops);
EXCEPTION WHEN OTHERS THEN
    RAISE NOTICE 'hnsw vector index access method not supported in this environment, skipping.';
END $$;

-- 4. Row-Level Security

ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE bookings ENABLE ROW LEVEL SECURITY;
ALTER TABLE conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE embeddings ENABLE ROW LEVEL SECURITY;
ALTER TABLE whatsapp_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE whatsapp_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE whatsapp_message_costs ENABLE ROW LEVEL SECURITY;
ALTER TABLE room_blocks ENABLE ROW LEVEL SECURITY;
ALTER TABLE booking_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE analytics_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE whatsapp_webhook_replay ENABLE ROW LEVEL SECURITY;

-- RLS Policies
DO $$ BEGIN
  IF (SELECT count(*) FROM pg_policies WHERE policyname = 'hotel_isolation_policy' AND tablename = 'users') = 0 THEN
    EXECUTE 'CREATE POLICY hotel_isolation_policy ON users FOR ALL USING (hotel_id = NULLIF(current_setting(''app.current_hotel_id'', true), '''')::UUID)';
  END IF;
  IF (SELECT count(*) FROM pg_policies WHERE policyname = 'booking_isolation_policy' AND tablename = 'bookings') = 0 THEN
    EXECUTE 'CREATE POLICY booking_isolation_policy ON bookings FOR ALL USING (hotel_id = NULLIF(current_setting(''app.current_hotel_id'', true), '''')::UUID)';
  END IF;
  IF (SELECT count(*) FROM pg_policies WHERE policyname = 'conversation_isolation_policy' AND tablename = 'conversations') = 0 THEN
    EXECUTE 'CREATE POLICY conversation_isolation_policy ON conversations FOR ALL USING (hotel_id = NULLIF(current_setting(''app.current_hotel_id'', true), '''')::UUID)';
  END IF;
  IF (SELECT count(*) FROM pg_policies WHERE policyname = 'embeddings_isolation_policy' AND tablename = 'embeddings') = 0 THEN
    EXECUTE 'CREATE POLICY embeddings_isolation_policy ON embeddings FOR ALL USING (hotel_id = NULLIF(current_setting(''app.current_hotel_id'', true), '''')::UUID)';
  END IF;
  IF (SELECT count(*) FROM pg_policies WHERE policyname = 'whatsapp_templates_isolation_policy' AND tablename = 'whatsapp_templates') = 0 THEN
    EXECUTE 'CREATE POLICY whatsapp_templates_isolation_policy ON whatsapp_templates FOR ALL USING (hotel_id = NULLIF(current_setting(''app.current_hotel_id'', true), '''')::UUID)';
  END IF;
  IF (SELECT count(*) FROM pg_policies WHERE policyname = 'whatsapp_accounts_isolation_policy' AND tablename = 'whatsapp_accounts') = 0 THEN
    EXECUTE 'CREATE POLICY whatsapp_accounts_isolation_policy ON whatsapp_accounts FOR ALL USING (hotel_id = NULLIF(current_setting(''app.current_hotel_id'', true), '''')::UUID)';
  END IF;
  IF (SELECT count(*) FROM pg_policies WHERE policyname = 'whatsapp_message_costs_isolation_policy' AND tablename = 'whatsapp_message_costs') = 0 THEN
    EXECUTE 'CREATE POLICY whatsapp_message_costs_isolation_policy ON whatsapp_message_costs FOR ALL USING (hotel_id = NULLIF(current_setting(''app.current_hotel_id'', true), '''')::UUID)';
  END IF;
  IF (SELECT count(*) FROM pg_policies WHERE policyname = 'room_blocks_isolation_policy' AND tablename = 'room_blocks') = 0 THEN
    EXECUTE 'CREATE POLICY room_blocks_isolation_policy ON room_blocks FOR ALL USING (hotel_id = NULLIF(current_setting(''app.current_hotel_id'', true), '''')::UUID)';
  END IF;
  IF (SELECT count(*) FROM pg_policies WHERE policyname = 'booking_history_isolation_policy' AND tablename = 'booking_history') = 0 THEN
    EXECUTE 'CREATE POLICY booking_history_isolation_policy ON booking_history FOR ALL USING (hotel_id = NULLIF(current_setting(''app.current_hotel_id'', true), '''')::UUID)';
  END IF;
  IF (SELECT count(*) FROM pg_policies WHERE policyname = 'analytics_events_isolation_policy' AND tablename = 'analytics_events') = 0 THEN
    EXECUTE 'CREATE POLICY analytics_events_isolation_policy ON analytics_events FOR ALL USING (hotel_id = NULLIF(current_setting(''app.current_hotel_id'', true), '''')::UUID)';
  END IF;
  IF (SELECT count(*) FROM pg_policies WHERE policyname = 'webhook_replay_isolation_policy' AND tablename = 'whatsapp_webhook_replay') = 0 THEN
    EXECUTE 'CREATE POLICY webhook_replay_isolation_policy ON whatsapp_webhook_replay FOR ALL USING (hotel_id = NULLIF(current_setting(''app.current_hotel_id'', true), '''')::UUID)';
  END IF;
END $$;

-- Done
SELECT 'JJ NEXUS database initialized successfully' AS status;
