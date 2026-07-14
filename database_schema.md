# Radha AI — PostgreSQL Database Schema

This document defines the database architecture for Radha AI. It includes the complete SQL DDL commands to set up tables, relationships, indexes, and PostgreSQL Row-Level Security (RLS) rules for multi-tenant isolation.

---

## 1. Database Extensions

We enable the `uuid-ossp` extension for generating UUIDs and the `pgvector` extension for storing and querying vector embeddings.

```sql
-- Enable Extensions
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "vector";
```

---

## 2. DDL Table Definitions

### 1. Hotels Table
Stores the global tenant hotel details, system configuration, and LLM preferences.
```sql
CREATE TABLE IF NOT EXISTS hotels (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name VARCHAR(255) NOT NULL,
    address TEXT,
    settings JSONB NOT NULL DEFAULT '{}'::jsonb,
    model_config JSONB NOT NULL DEFAULT '{"provider": "gemini", "model": "gemini-2.5-pro"}'::jsonb,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
);
```

### 2. Users Table
SaaS users (staff and super admins). Hashed passwords and RBAC roles are stored here.
```sql
CREATE TABLE IF NOT EXISTS users (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    email VARCHAR(255) UNIQUE NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    role VARCHAR(50) NOT NULL CHECK (role IN ('Super Admin', 'Hotel Admin', 'Manager', 'Receptionist', 'Staff')),
    hotel_id UUID REFERENCES hotels(id) ON DELETE CASCADE,
    password_changed_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
);
```

### 3. Staff Table
Tracks online/offline presence statuses, last seen timestamps, and concurrent chat workloads of staff members.
```sql
CREATE TABLE IF NOT EXISTS staff (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID UNIQUE NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    hotel_id UUID NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
    status VARCHAR(50) NOT NULL DEFAULT 'offline' CHECK (status IN ('online', 'offline')),
    last_seen TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    active_conversation_count INTEGER NOT NULL DEFAULT 0 CHECK (active_conversation_count >= 0),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
);
```

### 4. Guests Table
Contains guest CRM information. Phone numbers are in E.164 format to align with WhatsApp integration.
```sql
CREATE TABLE IF NOT EXISTS guests (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    hotel_id UUID NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
    name VARCHAR(255) NOT NULL,
    email VARCHAR(255),
    phone VARCHAR(50),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT unique_hotel_guest_phone UNIQUE (hotel_id, phone)
);
```

### 5. Conversations Table
Manages active chats. Tracks robust conversation states, takeover modes, 24-hour window timestamps, and automatic human escalation metrics.
```sql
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
    last_guest_message_at TIMESTAMP WITH TIME ZONE, -- for Meta 24-hour conversation window tracking
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
);
```

### 6. Messages Table
Individual message bubbles. Includes delivery status, read receipts, and message_uuid/idempotency keys to prevent duplications.
```sql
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
```

### 7. Room Types Table
Category classifications for hotel inventory.
```sql
CREATE TABLE IF NOT EXISTS room_types (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    hotel_id UUID NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
    name VARCHAR(255) NOT NULL,
    description TEXT,
    capacity INTEGER NOT NULL CHECK (capacity > 0),
    base_price DECIMAL(10, 2) NOT NULL CHECK (base_price >= 0.00)
);
```

### 8. Rooms Table
Individual physical rooms in the hotel.
```sql
CREATE TABLE IF NOT EXISTS rooms (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    hotel_id UUID NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
    room_number VARCHAR(50) NOT NULL,
    room_type_id UUID NOT NULL REFERENCES room_types(id) ON DELETE CASCADE,
    status VARCHAR(50) NOT NULL DEFAULT 'available' CHECK (status IN ('available', 'occupied', 'maintenance')),
    CONSTRAINT unique_hotel_room UNIQUE (hotel_id, room_number)
);
```

### 9. Bookings Table
Reservations linked to rooms and guests. No mock booking logic allowed.
```sql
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
```

### 10. Payments Table
Financial transactions.
```sql
CREATE TABLE IF NOT EXISTS payments (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    hotel_id UUID NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
    booking_id UUID NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
    amount DECIMAL(10, 2) NOT NULL CHECK (amount >= 0.00),
    status VARCHAR(50) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'completed', 'refunded', 'failed')),
    payment_method VARCHAR(50) NOT NULL CHECK (payment_method IN ('Stripe', 'UPI', 'Cash')),
    transaction_id VARCHAR(255),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
);
```

### 11. Knowledge Documents Table
Metadata for knowledge files (PDFs, menus, policies) uploaded by hotel admins. Includes versioning.
```sql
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
```

### 12. Embeddings Table
Vector chunks for the RAG search engine. Stores complete metadata and hotel ID for strict isolation.
```sql
CREATE TABLE IF NOT EXISTS embeddings (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    hotel_id UUID NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
    document_id UUID NOT NULL REFERENCES knowledge_documents(id) ON DELETE CASCADE,
    document_name VARCHAR(255) NOT NULL,
    chunk_index INTEGER NOT NULL CHECK (chunk_index >= 0),
    content TEXT NOT NULL,
    embedding VECTOR(1536) NOT NULL, -- Configured for OpenAI 1536 or Gemini 768 / 1536 as needed
    source_type VARCHAR(50) NOT NULL CHECK (source_type IN ('pdf', 'menu', 'policy', 'sop')),
    uploaded_by UUID REFERENCES users(id) ON DELETE SET NULL,
    version INTEGER NOT NULL DEFAULT 1 CHECK (version > 0),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
);
```

### 13. Notifications Table
System alerts displayed on the receptionist and manager dashboard.
```sql
CREATE TABLE IF NOT EXISTS notifications (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    hotel_id UUID NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
    user_id UUID REFERENCES users(id) ON DELETE CASCADE,
    message TEXT NOT NULL,
    type VARCHAR(50) NOT NULL CHECK (type IN ('takeover_request', 'new_booking', 'user_alert', 'escalation')),
    read BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
);
```

### 14. Analytics Table
Aggregated stats for the metrics system.
```sql
CREATE TABLE IF NOT EXISTS analytics (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    hotel_id UUID NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
    metric_name VARCHAR(100) NOT NULL,
    metric_value DECIMAL(18, 4) NOT NULL,
    recorded_date DATE NOT NULL,
    CONSTRAINT unique_hotel_metric_date UNIQUE (hotel_id, metric_name, recorded_date)
);
```

### 15. Handover Logs Table
Tracks manual chat takeovers, returns to AI responder, and staff-to-staff transfers.
```sql
CREATE TABLE IF NOT EXISTS handover_logs (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    conversation_id UUID NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
    staff_id UUID REFERENCES users(id) ON DELETE SET NULL,
    target_staff_id UUID REFERENCES users(id) ON DELETE SET NULL, -- for staff-to-staff transfer workflows
    event_type VARCHAR(50) NOT NULL CHECK (event_type IN ('takeover', 'return_to_ai', 'transfer')),
    handover_reason VARCHAR(100) NOT NULL DEFAULT 'manual_takeover' CHECK (handover_reason IN (
        'guest_requested_human', 'negative_sentiment', 'booking_issue', 
        'payment_issue', 'vip_guest', 'manual_takeover'
    )),
    start_time TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    end_time TIMESTAMP WITH TIME ZONE,
    duration INTEGER, -- duration in seconds, populated upon resolution or return_to_ai
    resolution_status VARCHAR(50) CHECK (resolution_status IN ('escalated', 'resolved', 'returned_to_ai', 'transferred')),
    timestamp TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
);
```

### 16. Audit Logs Table
System-wide security logs recording data updates and actions.
```sql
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
```

### 17. AI Token Logs Table
Calculates total LLM tokens used and actual cost tracking per completion.
```sql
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
```

### 18. WhatsApp Templates Table
Outbound approved templates synchronized from Meta's dashboard.
```sql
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
```

### 19. WhatsApp Accounts Table
Multi-number configuration details for WhatsApp Cloud API registrations per hotel.
```sql
CREATE TABLE IF NOT EXISTS whatsapp_accounts (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    hotel_id UUID NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
    phone_number_id VARCHAR(255) UNIQUE NOT NULL, -- Meta ID
    waba_id VARCHAR(255), -- WhatsApp Business Account ID
    phone_number VARCHAR(50) NOT NULL, -- E.164 string
    display_name VARCHAR(255),
    verify_token VARCHAR(255) NOT NULL, -- verify token per number endpoint
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
);
```

### 20. WhatsApp Message Costs Table
Logs individual messaging costs for billing analytics per hotel.
```sql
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
```

### 21. Room Blocks Table
Restricts room inventory availability for cleaning, maintenance, vip holds, or internal use.
```sql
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
```

### 22. Booking History Table
Tracks audit modification logs and status changes of booking records.
```sql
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
```

### 23. Analytics Events Table
Transactional event stream logging metrics, triggers, and reservations hooks.
```sql
CREATE TABLE IF NOT EXISTS analytics_events (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    hotel_id UUID NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
    event_name VARCHAR(100) NOT NULL,
    entity_type VARCHAR(100),
    entity_id UUID,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    timestamp TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
);
```

### 24. WhatsApp Webhook Replay Table
Meta message duplicate prevention webhook events registry.
```sql
CREATE TABLE IF NOT EXISTS whatsapp_webhook_replay (
    webhook_message_id VARCHAR(255) PRIMARY KEY,
    hotel_id UUID NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
    received_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
);
```


---

## 3. Database Indexes

For performance at scale and to ensure tenant queries run with sub-millisecond execution plans:

```sql
-- Indexes for Multi-Tenant Queries (Isolating by hotel_id)
CREATE INDEX idx_users_hotel ON users(hotel_id);
CREATE INDEX idx_guests_hotel ON guests(hotel_id);
CREATE INDEX idx_conversations_hotel ON conversations(hotel_id);
CREATE INDEX idx_rooms_hotel ON rooms(hotel_id);
CREATE INDEX idx_bookings_hotel ON bookings(hotel_id);
CREATE INDEX idx_payments_hotel ON payments(hotel_id);
CREATE INDEX idx_knowledge_docs_hotel ON knowledge_documents(hotel_id);
CREATE INDEX idx_embeddings_hotel ON embeddings(hotel_id);
CREATE INDEX idx_audit_logs_hotel ON audit_logs(hotel_id);
CREATE INDEX idx_ai_token_logs_hotel ON ai_token_logs(hotel_id);
CREATE INDEX idx_whatsapp_templates_hotel ON whatsapp_templates(hotel_id);
CREATE INDEX idx_whatsapp_accounts_hotel ON whatsapp_accounts(hotel_id);
CREATE INDEX idx_whatsapp_message_costs_hotel ON whatsapp_message_costs(hotel_id);
CREATE INDEX idx_room_blocks_hotel ON room_blocks(hotel_id);
CREATE INDEX idx_booking_history_hotel ON booking_history(hotel_id);
CREATE INDEX idx_analytics_events_hotel ON analytics_events(hotel_id);
CREATE INDEX idx_whatsapp_webhook_replay_hotel ON whatsapp_webhook_replay(hotel_id);

-- Operational Query Optimization Indexes
CREATE INDEX idx_messages_conversation ON messages(conversation_id);
CREATE INDEX idx_bookings_dates ON bookings(check_in, check_out);
CREATE INDEX idx_bookings_reference ON bookings(booking_reference);
CREATE INDEX idx_conversations_escalation ON conversations(escalation_status);

-- Vector Search Index (pgvector HNSW cosine ops)
CREATE INDEX idx_embeddings_vector ON embeddings USING hnsw (embedding vector_cosine_ops);
```

---

## 4. Multi-Tenant Row-Level Security (RLS)

To enforce isolation between hotels at the database level, we enable RLS on tenant-scoped tables. Below is the implementation example:

```sql
-- 1. Enable RLS on tables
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

-- 2. Create Security Policy
-- This policy checks if the app's current tenant parameter matches the row's hotel_id.
-- Next.js API executes `SET LOCAL app.current_hotel_id = 'hotel-uuid';` inside the transaction.

CREATE POLICY hotel_isolation_policy ON users
    FOR ALL
    USING (hotel_id = NULLIF(current_setting('app.current_hotel_id', true), '')::UUID);

CREATE POLICY booking_isolation_policy ON bookings
    FOR ALL
    USING (hotel_id = NULLIF(current_setting('app.current_hotel_id', true), '')::UUID);

CREATE POLICY conversation_isolation_policy ON conversations
    FOR ALL
    USING (hotel_id = NULLIF(current_setting('app.current_hotel_id', true), '')::UUID);

CREATE POLICY embeddings_isolation_policy ON embeddings
    FOR ALL
    USING (hotel_id = NULLIF(current_setting('app.current_hotel_id', true), '')::UUID);

CREATE POLICY whatsapp_templates_isolation_policy ON whatsapp_templates
    FOR ALL
    USING (hotel_id = NULLIF(current_setting('app.current_hotel_id', true), '')::UUID);

CREATE POLICY whatsapp_accounts_isolation_policy ON whatsapp_accounts
    FOR ALL
    USING (hotel_id = NULLIF(current_setting('app.current_hotel_id', true), '')::UUID);

CREATE POLICY whatsapp_message_costs_isolation_policy ON whatsapp_message_costs
    FOR ALL
    USING (hotel_id = NULLIF(current_setting('app.current_hotel_id', true), '')::UUID);

CREATE POLICY room_blocks_isolation_policy ON room_blocks
    FOR ALL
    USING (hotel_id = NULLIF(current_setting('app.current_hotel_id', true), '')::UUID);

CREATE POLICY booking_history_isolation_policy ON booking_history
    FOR ALL
    USING (hotel_id = NULLIF(current_setting('app.current_hotel_id', true), '')::UUID);

CREATE POLICY analytics_events_isolation_policy ON analytics_events
    FOR ALL
    USING (hotel_id = NULLIF(current_setting('app.current_hotel_id', true), '')::UUID);

CREATE POLICY webhook_replay_isolation_policy ON whatsapp_webhook_replay
    FOR ALL
    USING (hotel_id = NULLIF(current_setting('app.current_hotel_id', true), '')::UUID);
```
```
