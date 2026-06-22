# Radha AI — Complete System Architecture Design

This document details the production-grade, enterprise SaaS system design for **Radha AI**, an AI-powered Hotel Management, Booking, CRM, WhatsApp Automation, and Staff Collaboration Platform.

---

## 1. Folder Structure

We will use a monorepo-style setup containing the **Next.js Web Application** (Frontend, APIs, Database client, RAG logic, Dashboard) and a lightweight **Socket.IO Realtime Server** for handling WebSocket connections.

```
radha-ai/
├── websocket-server/            # Standalone Socket.IO Server (Deployed to Render/Fly.io)
│   ├── src/
│   │   ├── index.ts             # Main entry point
│   │   ├── socket-handlers.ts   # Chat room management & event dispatchers
│   │   └── types.ts             # Types for websocket payloads
│   ├── package.json
│   └── tsconfig.json
│
├── web-app/                     # Next.js 15 Frontend & Backend API Routes
│   ├── public/                  # Static assets
│   ├── src/
│   │   ├── app/                 # Next.js 15 App Router
│   │   │   ├── layout.tsx       # Root layout (Inter Font, Providers)
│   │   │   ├── page.tsx         # Radha AI public landing page / Guest widget demo
│   │   │   ├── login/           # Auth login page
│   │   │   ├── dashboard/       # Core Dashboard Layout & Pages
│   │   │   │   ├── layout.tsx   # Sidebar, Navbar, Role Checks
│   │   │   │   ├── page.tsx     # Overview Analytics
│   │   │   │   ├── chats/       # Live Chat Module & Takeover
│   │   │   │   ├── bookings/    # Booking management Engine
│   │   │   │   ├── guests/      # Guest CRM
│   │   │   │   ├── knowledge/   # Knowledge Base Uploads (RAG management)
│   │   │   │   ├── staff/       # Staff user list & RBAC
│   │   │   │   └── settings/    # Hotel settings & API configs
│   │   │   └── api/             # Next.js Serverless API Route Handlers
│   │   │       ├── auth/[...nextauth]/route.ts # NextAuth/Auth.js configuration
│   │   │       ├── chat/
│   │   │       │   ├── message/route.ts        # Send/Receive message, trigger AI
│   │   │       │   └── takeover/route.ts       # Toggle AI/Human responder modes
│   │   │       ├── bookings/route.ts           # Room availability & reservations
│   │   │       ├── knowledge/
│   │   │       │   ├── upload/route.ts         # PDF parse, chunk, embed, store
│   │   │       │   └── search/route.ts         # Vector search testing endpoint
│   │   │       └── whatsapp/
│   │   │           └── webhook/route.ts        # WhatsApp Cloud API Webhook (GET/POST)
│   │   │
│   │   ├── components/          # React Components
│   │   │   ├── ui/              # ShadCN UI components (Button, Input, Dialog, etc.)
│   │   │   ├── dashboard/       # Dashboard specific views & layouts
│   │   │   ├── chat/            # Real-time chat bubbles & message windows
│   │   │   └── shared/          # Navigation, Header, Sidebar
│   │   │
│   │   ├── hooks/               # Custom React hooks (useSocket, useAuth, etc.)
│   │   ├── lib/                 # Core server & client logic
│   │   │   ├── db/              # Prisma / pg connection pools
│   │   │   ├── ai/              # OpenAI & Gemini API client wrappers
│   │   │   ├── rag/             # Chunking utilities & embedding helpers
│   │   │   ├── whatsapp/        # WhatsApp Cloud API SDK wrappers
│   │   │   └── utils.ts         # General utilities
│   │   │
│   │   └── types/               # TypeScript interfaces & types
│   │
│   ├── middleware.ts            # Next.js Route Protection & Rate Limiting
│   ├── tailwind.config.ts       # Design Tokens (Harmonious Dark Theme, gradients)
│   ├── package.json
│   └── tsconfig.json
```

---

## 2. Database Architecture

We use **PostgreSQL** (hosted via Supabase) with the **pgvector** extension enabled for vector embedding storage.

```mermaid
erDiagram
    hotels ||--o{ users : "has"
    hotels ||--o{ rooms : "contains"
    hotels ||--o{ guests : "serves"
    hotels ||--o{ knowledge_documents : "knows"
    hotels ||--o{ audit_logs : "tracks"
    hotels ||--o{ whatsapp_templates : "manages"
    
    users ||--|| staff : "is_staff"
    users ||--o{ audit_logs : "triggers"
    
    guests ||--o{ conversations : "initiates"
    conversations ||--o{ messages : "contains"
    conversations ||--o{ handover_logs : "tracks"
    conversations ||--o{ ai_token_logs : "accumulates"
    
    rooms ||--o{ bookings : "reserved_by"
    guests ||--o{ bookings : "makes"
    bookings ||--o{ payments : "bills"
    
    room_types ||--o{ rooms : "categorizes"
    hotels ||--o{ room_types : "configures"
    
    knowledge_documents ||--o{ embeddings : "contains_vectors"
```

### Core PostgreSQL Tables & Multi-Tenant Design
Every transactional table references `hotel_id` to enforce data boundaries. Database Row-Level Security (RLS) is used as a safety layer on top of application-level tenancy checks.

1. **`hotels`**: ID, name, address, settings (JSONB), model_config (JSONB), created_at.
2. **`users`**: ID, email, password_hash, role (Super Admin, Hotel Admin, Receptionist, Manager, Staff), hotel_id (nullable), created_at.
3. **`staff`**: ID, user_id, hotel_id, status (Active, Offline), created_at.
4. **`guests`**: ID, name, email, phone (E.164, unique for WhatsApp identity), hotel_id, created_at.
5. **`conversations`**: ID, guest_id, hotel_id, responder_mode (`ai` | `human`), escalation_status (`none` | `pending` | `escalated`), escalation_reason, assigned_staff_id (nullable), platform (`whatsapp` | `webchat`), created_at, updated_at.
6. **`messages`**: ID, conversation_id, sender_type (`guest` | `staff` | `ai`), sender_name, message, media_url (nullable), timestamp, meta (JSONB).
7. **`rooms`**: ID, hotel_id, room_number, room_type_id, status (`available` | `occupied` | `maintenance`).
8. **`room_types`**: ID, hotel_id, name, description, capacity, base_price.
9. **`bookings`**: ID, guest_id, room_id, check_in, check_out, status, total_price, payment_status, created_at.
10. **`payments`**: ID, booking_id, amount, status, payment_method, transaction_id, created_at.
11. **`knowledge_documents`**: ID, hotel_id, title, content (raw/sanitized), type (`pdf` | `menu` | `policy` | `sop`), file_url, created_at.
12. **`embeddings`**: ID, document_id, chunk_index, content, embedding (vector), created_at.
13. **`notifications`**: ID, hotel_id, user_id (nullable), message, type, read, created_at.
14. **`analytics`**: ID, hotel_id, metric_name, metric_value, recorded_date.
15. **`handover_logs`**: ID, conversation_id, staff_id, event_type (`takeover` | `return_to_ai`), timestamp.
16. **`audit_logs`**: ID, hotel_id, user_id (nullable), action, entity_type, entity_id, metadata (JSONB), timestamp.
17. **`ai_token_logs`**: ID, hotel_id, conversation_id, message_id (nullable), provider (`openai` | `gemini`), model_name, prompt_tokens, completion_tokens, cost, created_at.
18. **`whatsapp_templates`**: ID, hotel_id, name, language, category, components (JSONB), status (`pending` | `approved` | `rejected`), meta_template_id, created_at, updated_at.

---

## 3. API Architecture

Next.js Serverless API endpoints handle standard CRUD, auth, and logic.

### Endpoints
* **Auth**:
  - `POST /api/auth/register` / `POST /api/auth/[...nextauth]`.
* **Live Chat & Takeover**:
  - `GET /api/chat/conversations` / `GET /api/chat/messages?conversation_id={id}`.
  - `POST /api/chat/message`: Post new message. Triggers AI.
  - `POST /api/chat/takeover`: Toggle `responder_mode` (`takeover` | `return_to_ai`), log handover event, update status.
  - `POST /api/chat/escalate`: Force human escalation manual fallback.
* **WhatsApp Cloud Webhook & Templates**:
  - `GET/POST /api/whatsapp/webhook`: Hub verification / Inbound webhook parser.
  - `GET /api/whatsapp/templates`: List templates synced from Meta.
  - `POST /api/whatsapp/templates/send`: Outbound templated notifications (e.g. check-in confirmations).
* **Bookings**:
  - `GET/POST /api/bookings`.
* **Knowledge System (RAG)**:
  - `POST /api/knowledge/upload`: Parse, sanitize, chunk, embed, store.

---

## 4. Authentication & Authorization Architecture

1. **NextAuth.js**: Implements JWT Sessions. JWT token encodes `user_id`, `role`, `hotel_id`, and `email`.
2. **Access Middleware**: Intercepts dashboard routes (`/dashboard/*`) and API endpoints (`/api/dashboard/*`). Parses JWT and isolates access by checking if the request context has a matching `hotel_id`.
3. **RBAC Control**:
   - **Super Admin**: System-wide global dashboard.
   - **Hotel Admin**: Manage hotel settings, rooms, billing, and staff.
   - **Manager**: Manage bookings, override pricing, edit knowledge base/SOPs, configure AI models.
   - **Receptionist**: Handle chats, takeover AI conversations, manage guest check-ins/bookings.
   - **Staff**: Mark rooms as clean/maintenance, view task allocations.

---

## 5. WebSocket Architecture

We deploy a standalone **Node.js + TypeScript Socket.IO server** on Render/Fly.io.

```mermaid
sequenceDiagram
    participant Guest as Guest Webchat / WhatsApp
    participant API as Next.js Web App API
    participant WS as Socket.IO Server
    participant Staff as Staff Dashboard UI

    Guest->>API: Send message (HTTP POST / webhook)
    API->>API: Save message to PostgreSQL
    Note over API: If responder_mode == "ai"
    API->>API: Trigger RAG pipeline & LLM response
    API->>API: Save AI reply & token logs to PostgreSQL
    API->>WS: Broadcast message via Socket.IO
    WS->>Staff: Push message event to hotel room in real-time
```

* **Room Isolation**: When dashboard clients connect, they verify their NextAuth JWT token. Upon validation, the server assigns them to their specific hotel room: `hotel_room_{hotel_id}`.
* **Scaling / State**: The socket server uses a Redis Adapter (`@socket.io/redis-adapter`) to support multiple cluster nodes and ensure message synchronization.

---

## 6. AI Architecture & Cost Tracking

```mermaid
flowchart TD
    Inbound[Inbound Message] --> ModeCheck{Responder Mode?}
    ModeCheck -- Human --> Dashboard[Route to Dashboard only]
    ModeCheck -- AI --> RAG[RAG Retrieval Pipeline]
    RAG --> SystemPrompt[Construct System Prompt]
    SystemPrompt --> ConfigQuery[Query Hotel LLM Config]
    ConfigQuery --> ModelGateway[Model Gateway Abstraction]
    
    ModelGateway -- config: gpt-4o --> GPT[OpenAI GPT-4o]
    ModelGateway -- config: gemini-2.5-pro --> Gemini[Gemini 2.5 Pro]
    
    GPT --> TrackCost[Log Token Count & Calculate USD Cost]
    Gemini --> TrackCost
    
    TrackCost --> SaveDB[Save AI response to DB]
    SaveDB --> PushWS[Push to Socket.IO]
```

### Configurable Model Gateway
* Hotels choose their preferred engine via `hotels.model_config`.
* Defaults supported: `gpt-4o` and `gemini-2.5-pro`.
* **Cost Tracking**: Every completion tracks `prompt_tokens` and `completion_tokens`. The application gateway uses a price mapping dictionary (cost per million tokens) to write the exact consumption to `ai_token_logs` table for billing and analytical calculations.

---

## 7. RAG & Secure Document Pipeline

To prevent data leaks and maintain compliance, uploaded document texts are sanitized before entering the vector search engine.

```mermaid
flowchart LR
    Upload[Upload PDF/Doc] --> Scan[Malware & File Type Scan]
    Scan --> PIISanitize[PII Masking & Scrubbing]
    PIISanitize --> Parse[Extract Raw Text]
    Parse --> Chunk[Recursive Character Splitter]
    Chunk --> Embed[Embeddings Generator]
    Embed --> StoreDB[PostgreSQL pgvector Store]
```

1. **File Sanitization**: Checks files for virus definitions, validates content-type signatures (avoiding spoofed extensions), and limits file sizes to 15MB.
2. **PII Masking**: Uses a regex-based and token-based parser to strip sensitive guest details (e.g. credit cards, social identification numbers, private passwords) from the text before chunking.
3. **Indexing**: Chunks are processed via `text-embedding-3-small` (1536-dim) or `text-embedding-004` (768-dim) and written to PostgreSQL with an HNSW index:
   ```sql
   CREATE INDEX ON embeddings USING hnsw (embedding vector_cosine_ops);
   ```

---

## 8. WhatsApp Integration Architecture

### A. Webhook Pipeline & Sync
* **Idempotent Webhook Handler**: Immediate HTTP 200 response to Meta. Payload queue parses text, delivery receipts, or media attachments.
* **Sync**: Pushes updates in real-time to the dashboard via Socket.IO.

### B. Takeover & Manual Controls
* **Staff Takeover**: Updates `conversations.responder_mode = 'human'`. Emits `takeover_status_changed` event.
* **AI Recovery**: Reverts state to `'ai'`. Logs transaction history in `handover_logs`.

### C. Inbound Media Handling & Virus Scan
* Hook fetches binary content from Meta's API using the payload `media_id`.
* The downloaded stream is validated for file size limits (15MB) and MIME signature correctness.
* The file is passed to an antivirus/security scanner (local EICAR validation and TCP socket scan connection to a ClamAV daemon).
* Upon validation, the file is uploaded to **Supabase Storage** under the `chats` bucket: `/hotels/{hotel_id}/chats/{conversation_id}/{timestamp}_{filename}`.
* A metadata reference is logged in the database (`knowledge_documents` and `messages` tables).

### D. 24-Hour Conversation Window Tracking & Template Enforcement
* The `conversations` table maintains a `last_guest_message_at` timestamp.
* Every inbound guest message updates this timestamp, starting or extending the 24-hour session.
* Before dispatching a staff outbound message, the server validates if the current time is within 24 hours of `last_guest_message_at`.
* If expired, free-text outbound messages are blocked by the API, enforcing that only pre-approved Meta **WhatsApp Templates** can be transmitted.

### E. Webhook and Messaging Rate Limiting
* **Inbound Rate Limiting**: Webhook limits incoming guest traffic per phone number to 20 messages per minute. Excess payloads receive a `429 Too Many Requests` code.
* **Outbound Rate Limiting**: The dispatching client tracks outbound queue throughput per hotel connection to stay below the 50 messages per minute rate (conforming to WhatsApp Cloud API tiers).

### F. Outbound Message Status Tracking
* Outbound message dispatch operates across granular states:
  - `queued`: Message stored in the database database, waiting for Meta API response.
  - `sent`: Successfully sent to Meta API (received valid message ID mapping).
  - `delivered`: Meta delivery confirmation receipt hook received.
  - `read`: Meta read receipt hook received.
  - `failed`: Meta API or delivery failure hook received.

### G. Voice Note Transcription Workflow
* Inbound voice note attachments (`audio/ogg`, `audio/opus`) trigger a transcription handler.
* The handler streams the downloaded audio binary to OpenAI's Whisper API (`whisper-1`) to perform speech-to-text.
* The returned text is saved as a message from the guest, prefixed with `[Voice Note Transcript]`, feeding directly into the active AI RAG agent context.

### H. Multi-Number WhatsApp Accounts
* Hotels register unique Meta `phone_number_id` values in the `whatsapp_accounts` table.
* Incoming webhook payloads include Meta `metadata.phone_number_id`.
* The server resolves this identifier dynamically to isolate the corresponding `hotel_id` and load the tenant's configuration settings.

### I. Messaging Cost Tracking & Billing Analytics
* Outbound messages are billed according to Meta category pricing tiers:
  - **Marketing**: $0.08 / conversation message.
  - **Utility**: $0.03 / conversation message.
  - **Authentication**: $0.04 / conversation message.
  - **Service**: $0.015 / customer-initiated response.
* Every message logs its transactional category, direction, and cost (USD) in the `whatsapp_message_costs` database table for reporting dashboard metrics.

---

## 9. Multi-Tenancy & Security Isolation

* **Tenant Isolation**: Every query checks and filters by `hotel_id`. PostgreSQL Row-Level Security (RLS) policies block unauthorized reads or writes between tenants.
* **Context Middleware**: Request contexts set a transaction-scoped environment variable:
  ```sql
  SET LOCAL app.current_hotel_id = 'hotel-uuid-here';
  ```
  RLS policies match this variable against table row `hotel_id` values to prevent cross-tenant queries.

---

## 10. Audit Logging System

Every security-sensitive event (auth modifications, billing changes, room configuration edits, document additions, guest booking overrides, and chat takeovers) writes to the `audit_logs` table.
* **Schema**:
  - `id`: UUID (Primary Key)
  - `hotel_id`: UUID (Foreign Key, references `hotels.id`)
  - `user_id`: UUID (Foreign Key, references `users.id`, NULL for system automations)
  - `action`: VARCHAR (e.g. `USER_LOGIN`, `BOOKING_MODIFY`, `AI_TAKEOVER`, `DOC_UPLOAD`)
  - `entity_type`: VARCHAR (e.g. `bookings`, `conversations`, `knowledge_documents`)
  - `entity_id`: UUID
  - `metadata`: JSONB (captures source IP, user-agent, changes list with old/new state values)
  - `timestamp`: TIMESTAMP WITH TIME ZONE

---

## 11. Automatic Human Escalation Engine

An automated background service tracks AI agent confidence and triggers manual takeover flags.
* **Escalation Triggers**:
  1. **Low Retrieval Score**: If RAG search returns documents with similarity scores below `0.65` for three consecutive customer queries.
  2. **Negative Sentiment**: NLP analysis detects high anger, frustration, or negative emotion patterns.
  3. **Direct Intent**: Guest inputs phrases like "talk to a human", "agent", "manager", "representative", or "help".
  4. **Looping Detection**: Guest repeats the same question or pattern four times.
* **Escalation Flow**:
  - Sets `conversations.escalation_status = 'pending'`.
  - Sets `conversations.responder_mode = 'human'`.
  - Broadcasts a real-time `new_escalation_alert` WebSocket message to the `hotel_room_{hotel_id}` socket room, triggering a visual flashing notification on the dashboard UI.
  - Inserts record into `notifications` and logs the event in `handover_logs` as `system_escalation`.

---

## 12. WhatsApp Template Management

For outbound notifications (e.g., booking confirmations, check-in reminders, payment alerts), Meta requires pre-approved Templates.
* **Template Registry**: Templates are synced periodically from Meta and stored in `whatsapp_templates`.
* **Fields**:
  - `id`: UUID (Primary Key)
  - `hotel_id`: UUID (Foreign Key)
  - `name`: VARCHAR (Template name identifier)
  - `language`: VARCHAR (e.g., `en_US`, `es_ES`)
  - `category`: VARCHAR (e.g., `UTILITY`, `MARKETING`, `AUTHENTICATION`)
  - `components`: JSONB (raw structures containing placeholders like `{{1}}`, `{{2}}`)
  - `status`: VARCHAR (`APPROVED`, `PENDING`, `REJECTED`)
* **Dynamic Builder API**: The booking engine merges variables (guest name, room number, dates) into placeholders, formats the Meta API payload, and transmits the transaction.

---

## 13. Backup and Disaster Recovery Architecture

* **Database Backups (PostgreSQL)**:
  - Daily automated snapshots.
  - Supabase Point-in-Time Recovery (PITR) enabling rollback capabilities to any exact second within the last 7 to 30 days.
* **Replication**: High-availability read-replicas configured for quick DNS switches in case the primary master database fails.
* **Storage Redundancy**: Supabase Storage buckets configured with multi-region replication and object versioning to recover modified/deleted documents.
* **Disaster Recovery Drills**: Automated monthly integrity checks and schema restores in test containers.

---

## 14. Booking Engine Architecture

### A. Lifecycle State Transitions
Every reservation navigates a structured workflow:
1. `pending`: Initial creation waiting for validation or deposit.
2. `confirmed`: Reservation confirmed, room blocked.
3. `checked_in`: Guest arrives, room keys issued, room status set to `occupied`.
4. `checked_out`: Guest departs, invoice finalized, room block released, room status set to `cleaning`.
5. `cancelled`: Reservation dropped (releases the room block).
6. `no_show`: Reservation active but guest failed to arrive by deadline.

### B. Room Blocking & Maintenance Registry
Rooms can be temporarily taken out of inventory by creating a record in the `room_blocks` table with dynamic blocks:
* `cleaning`: Housekeeping service actively prepping the room.
* `maintenance`: Facilities repair or maintenance issues (blocks the room from booking calendars).
* `vip_hold`: Management priority blocks.
* `internal_use`: Staff or administration lodging blocks.

### C. Concurrency Control & Double Booking Prevention
To eliminate race conditions where two threads try to reserve the same room for overlapping dates simultaneously, the Booking Engine executes queries inside a transaction with pessimistic locking:
1. Opens database transaction.
2. Executes query with `FOR UPDATE` lock on the specific room row or query checks of existing bookings.
3. Performs date range checks:
   - Check if any bookings overlap: `(check_in < $end_date) AND (check_out > $start_date)` (excluding `cancelled` bookings).
   - Check if any `room_blocks` overlap: `(start_time < $end_date) AND (end_time > $start_date)`.
4. If overlapping blocks are present, rolls back and aborts the transaction with an availability error.
5. If vacant, inserts the new booking and commits the transaction, releasing the lock.

### D. Extended Pricing Mechanics
The pricing engine computes granular billing details:
* **Subtotal**: Base room price * duration (number of nights).
* **Tax Amount**: Calculated percentage based on tax rules (default 18% GST).
* **Discount Amount**: Optional promotional rate cuts.
* **Total Amount**: `Subtotal + Tax Amount - Discount Amount`.

### E. Modification History Tracking
All modifications (room switches, check-in date adjustments, pricing overrides, state transitions) insert audit history logs into the `booking_history` table. The JSONB payload documents a structured diff (`old_state` vs `new_state`) alongside the active receptionist/manager user ID.

### F. Analytics Hooks
Key booking lifecycle changes emit analytics hooks writing to the `analytics_events` table (recording metrics like `booking_conversion_rate`, `channel_revenue`, `room_occupancy`). These feeds enable future operational reporting and dashboard statistics.

---

## 15. Dashboard UI & UX Design System

### A. Core Layout & Navigation
* **Global Overview Page**: Displays high-level analytics widgets:
  - Occupancy rates (booked vs blocked vs vacant rooms count).
  - Booking conversions and channel distributions.
  - Revenue metrics (subtotals, tax totals, discount summaries).
  - Active chats workload per staff member.
  - AI RAG token metrics & pricing logging summaries.
  - WhatsApp webhook rate limits and messaging costs.
* **Booking Calendar View**: Interactive timeline/grid mapping rooms to occupied calendar days.
* **Notification Center**: Real-time slide-out tray for live booking events, human takeover escalations, and staff presence alerts.
* **Command Palette (Ctrl+K)**: Quick launcher enabling keyboard-based navigation across rooms, guests, bookings, and chats.
* **Global Search**: Search index querying PostgreSQL tables across guests, bookings, conversations, and rooms.
* **Guest Activity Timeline**: Vertical timeline component showing creation dates, chat events, bookings, check-in/out transitions, and staff notes.
* **System Health Monitor**: Live metrics widgets showing database connections pool counts, WebSocket latency, background worker queue lengths, and ClamAV status.

### B. Role-Based Access Control (RBAC) UI Rendering
The layout filters modules and visual components based on the user's role encoded in the NextAuth JWT:
* **Super Admin**: Full visibility including system configurations, multi-hotel billing details, and health metrics.
* **Hotel Admin / Manager**: Settings editing, RAG knowledge uploads, pricing discount overrides, and staff schedules.
* **Receptionist / Staff**: Chat takeovers, booking creations, check-in/out toggles, room cleaning blocks. Restricted from modifying LLM config or viewing system health metrics.

### C. Theme Engine
* Supports both **Light** and **Dark** themes.
* Uses standard CSS variables (`--background`, `--foreground`, `--primary`, etc.) linked to a toggled `.dark` class on the root `<html>` element.
* Transition animations on themes are softened using Framer Motion.


