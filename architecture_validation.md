# Radha AI — Complete Architecture Validation

This document contains the final architectural layout, maps, and flow diagrams validating the system design for **Radha AI** before Phase 2 implementation.

---

## 1. Complete Repository Tree

```
radha-ai/
├── websocket-server/            # Standalone Socket.IO Server (Render/Fly.io)
│   ├── src/
│   │   ├── index.ts             # Server entry point (HTTP & Socket.IO server init)
│   │   ├── socket-handlers.ts   # Connection listeners & Room managers
│   │   └── types.ts             # WebSocket payload types
│   ├── package.json
│   ├── tsconfig.json
│   └── .env.example
│
└── web-app/                     # Next.js 15 Web Application
    ├── public/                  # Static assets
    │   └── assets/
    │       └── logo.png
    ├── src/
    │   ├── app/                 # Next.js App Router Pages & APIs
    │   │   ├── layout.tsx       # Root layout, HTML, Google Font, Theme Providers
    │   │   ├── page.tsx         # Guest landing page & Web Chat widget demo
    │   │   ├── login/
    │   │   │   └── page.tsx     # Staff login form page
    │   │   ├── dashboard/       # Dashboard routes
    │   │   │   ├── layout.tsx   # Sidebar navigation & Top navigation headers
    │   │   │   ├── page.tsx     # Overview panel & Revenue charts
    │   │   │   ├── chats/
    │   │   │   │   └── page.tsx # Real-time chat & Takeover interface
    │   │   │   ├── bookings/
    │   │   │   │   └── page.tsx # Booking CRM & Availability board
    │   │   │   ├── guests/
    │   │   │   │   └── page.tsx # Guest CRM record listings
    │   │   │   ├── knowledge/
    │   │   │   │   └── page.tsx # Document uploads & RAG search management
    │   │   │   ├── staff/
    │   │   │   │   └── page.tsx # Staff RBAC settings
    │   │   │   └── settings/
    │   │   │       └── page.tsx # Hotel configs (LLM selections & WhatsApp APIs)
    │   │   └── api/             # Next.js API Routes (Serverless Route Handlers)
    │   │       ├── auth/
    │   │       │   └── [...nextauth]/
    │   │       │       └── route.ts  # NextAuth config (Credentials provider)
    │   │       ├── chat/
    │   │       │   ├── conversations/
    │   │       │   │   └── route.ts  # Fetch client active chat listings
    │   │       │   ├── messages/
    │   │       │   │   └── route.ts  # GET message histories / POST manual replies
    │   │       │   ├── takeover/
    │   │       │   │   └── route.ts  # Handover controller toggling AI/Human modes
    │   │       │   └── escalate/
    │   │       │       └── route.ts  # Manual escalation push endpoints
    │   │       ├── bookings/
    │   │       │   └── route.ts      # Bookings CRUD & Room Availability checking
    │   │       ├── knowledge/
    │   │       │   ├── upload/
    │   │       │   │   └── route.ts  # PDF parser & Vector embedding engine hook
    │   │       │   └── search/
    │   │       │       └── route.ts  # Context semantic search checker
    │   │       └── whatsapp/
    │   │           ├── webhook/
    │   │           │   └── route.ts  # Meta Cloud Webhook (GET verify / POST handle)
    │   │           └── templates/
    │   │               └── route.ts  # Sync WhatsApp approved message templates
    │   │
    │   ├── components/          # Reusable UI Components
    │   │   ├── ui/              # ShadCN components (button, dialog, input, etc.)
    │   │   ├── dashboard/       # Dashboard elements (sidebar, analytics-charts)
    │   │   ├── chat/            # Real-time chat bubbles, guest lists, takeover buttons
    │   │   └── shared/          # Global providers (ThemeProvider, ToastProvider)
    │   │
    │   ├── hooks/               # React Custom Hooks
    │   │   ├── use-socket.ts    # Socket.IO connection client hook
    │   │   └── use-toast.ts     # Global alert controller hook
    │   │
    │   ├── lib/                 # Service layer utility scripts
    │   │   ├── db/
    │   │   │   ├── client.ts    # Prisma / Postgres Pool initialization script
    │   │   │   └── index.ts     # Core database query utilities
    │   │   ├── ai/
    │   │   │   ├── gateway.ts   # Model engine router gateway wrapper
    │   │   │   ├── openai.ts    # OpenAI integration client helper
    │   │   │   └── gemini.ts    # Gemini API integration helper
    │   │   ├── rag/
    │   │   │   ├── parser.ts    # Raw document file parsers
    │   │   │   ├── chunker.ts   # Document splitter utilities
    │   │   │   ├── sanitizer.ts # Malware signature cleaner & PII masking
    │   │   │   └── embed.ts     # Embedding generator calls
    │   │   ├── whatsapp/
    │   │   │   └── api.ts       # Meta Outbound message API wrapper
    │   │   └── utils.ts         # Generic Tailwind CSS mergers & helpers
    │   │
    │   ├── types/               # TypeScript Typings
    │   │   ├── index.ts
    │   │   ├── db.ts            # Generated database interfaces
    │   │   └── chat.ts          # Socket event & room interfaces
    │   │
    │   └── middleware.ts        # Next.js Route Protection, JWT verification, Rate limiter
    │
    ├── tailwind.config.ts       # Themes, color schemes (Harmonious Dark Theme, gradients)
    ├── postcss.config.mjs
    ├── next.config.ts           # Next.js compiler settings
    ├── package.json
    └── tsconfig.json
```

---

## 2. API Route Map

| Method | Endpoint | Description | Request Body | Response (Success) | Auth Required |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **POST** | `/api/auth/register` | Register new administrator | `{ email, password, hotel_name }` | `{ status: 201, user: { id, email } }` | No |
| **POST** | `/api/auth/[...nextauth]` | JWT Login / Session retrieval | `{ username, password }` | NextAuth Cookie | No |
| **GET** | `/api/chat/conversations` | Fetch conversations list | *None* | `[ { id, guest: { name }, status } ]` | Yes (RBAC) |
| **GET** | `/api/chat/messages` | Get chat history | *Query: ?conversation_id={id}* | `[ { id, sender, message, timestamp } ]` | Yes (RBAC) |
| **POST** | `/api/chat/message` | Send guest web chat message | `{ conversation_id, message }` | `{ status: 200, sent: true }` | No |
| **POST** | `/api/chat/takeover` | Force takeover state toggle | `{ conversation_id, action: 'takeover'\|'return_to_ai' }` | `{ success: true, responder_mode }` | Yes (RBAC) |
| **POST** | `/api/chat/escalate` | Manual staff notification push | `{ conversation_id, reason }` | `{ success: true, escalated: true }` | No / System |
| **GET** | `/api/bookings` | Fetch list of active bookings | *None* | `[ { id, guest_name, room_number } ]` | Yes (RBAC) |
| **POST** | `/api/bookings` | Create new reservation | `{ guest_id, room_type_id, check_in, check_out }` | `{ booking_id, total_price, status: 'Confirmed' }` | Yes (RBAC) |
| **POST** | `/api/knowledge/upload` | Ingest new document info | `Multipart Form: { file, type }` | `{ success: true, chunks_stored: 24 }` | Yes (RBAC) |
| **GET** | `/api/whatsapp/webhook` | Meta Webhook token verification | *Query: hub.verify_token & hub.challenge* | `hub.challenge (plain text)` | No |
| **POST** | `/api/whatsapp/webhook` | Meta Inbound events receiver | `{ entry: [ { changes: [...] } ] }` | `HTTP 200 OK` | No (Meta verification) |

---

## 3. Database Table Dependency Diagram

```mermaid
erDiagram
    hotels ||--o{ users : "has_users"
    hotels ||--o{ rooms : "contains_rooms"
    hotels ||--o{ guests : "serves_guests"
    hotels ||--o{ knowledge_documents : "manages_docs"
    hotels ||--o{ audit_logs : "records_logs"
    hotels ||--o{ whatsapp_templates : "saves_templates"
    
    users ||--|| staff : "is_staff"
    users ||--o{ audit_logs : "triggers_actions"
    
    guests ||--o{ conversations : "initiates_convs"
    conversations ||--o{ messages : "contains_msgs"
    conversations ||--o{ handover_logs : "logs_handovers"
    conversations ||--o{ ai_token_logs : "tracks_tokens"
    
    rooms ||--o{ bookings : "receives_bookings"
    guests ||--o{ bookings : "places_bookings"
    bookings ||--o{ payments : "bills_payments"
    
    room_types ||--o{ rooms : "classifies_rooms"
    hotels ||--o{ room_types : "defines_pricing"
    
    knowledge_documents ||--o{ embeddings : "stores_vectors"
```

---

## 4. Socket.IO Event Map

All WebSocket operations require JWT token validation upon connection.

### Outbound Events (Server-to-Client)
* `new_message`: Sent to `hotel_room_{hotel_id}` when a guest/webhook inserts a message.
  - *Payload*: `{ conversation_id: string, message: MessageObject }`
* `takeover_status_changed`: Broadcasted when staff overrides state.
  - *Payload*: `{ conversation_id: string, responder_mode: 'ai' | 'human', assigned_staff_id: string | null }`
* `new_escalation_alert`: Broadcasted when the AI engine triggers escalation.
  - *Payload*: `{ conversation_id: string, reason: string, guest_name: string }`
* `new_booking_notification`: Emitted upon instant guest reservation.
  - *Payload*: `{ booking_id: string, guest_name: string, total_price: number }`

### Inbound Events (Client-to-Server)
* `join_hotel_room`: Sent by dashboard clients upon loading.
  - *Payload*: `{ token: string, hotel_id: string }`
  - *Server Action*: Validates JWT token, confirms role membership, registers client connection to channel `hotel_room_{hotel_id}`.

---

## 5. Authentication Flow Diagram

```mermaid
sequenceDiagram
    participant User as Staff Member / Mobile App
    participant Middleware as Next.js API Middleware
    participant Auth as NextAuth.js (JWT Store)
    participant DB as PostgreSQL DB

    User->>Auth: Submit Login Credentials (email, password)
    Auth->>DB: Query User record & password_hash
    DB->>Auth: User verified (Hotel ID matched)
    Auth->>User: Issue JWT Cookie (contains user_id, role, hotel_id)
    
    Note over User, Middleware: For subsequent API calls
    User->>Middleware: Request API endpoint (/api/bookings) + JWT
    Middleware->>Middleware: Validate JWT & check permissions (RBAC)
    Middleware->>DB: Execute Query (SET LOCAL app.current_hotel_id = jwt.hotel_id)
    DB->>Middleware: Return Tenant-Isolated Data
    Middleware->>User: JSON response payload
```

---

## 6. RAG Ingestion Flow Diagram

```mermaid
flowchart TD
    In[Admin Uploads File] --> FormatCheck{Valid PDF/Doc/TXT?}
    FormatCheck -- No --> Error[Reject Request]
    FormatCheck -- Yes --> VirusScan[Virus & Malware Scanner]
    VirusScan -- Threat Detected --> Block[Log Security Alert & Delete]
    VirusScan -- Clean --> Sanitizer[PII Scrubbing & Sanitization]
    Sanitizer --> Chunk[Recursive Text Splitter]
    Chunk --> EmbeddingGateway{Query Embedding Model}
    EmbeddingGateway -- config: openai --> EmbedOpenAI[OpenAI text-embedding-3-small]
    EmbeddingGateway -- config: gemini --> EmbedGemini[Gemini text-embedding-004]
    EmbedOpenAI --> FormatVector[Generate 1536-dim Vector]
    EmbedGemini --> FormatVector
    FormatVector --> SaveDB[Store in pgvector Database]
```

---

## 7. WhatsApp Synchronization Flow Diagram

```mermaid
sequenceDiagram
    participant Guest as Guest Mobile (WhatsApp)
    participant Webhook as Next.js Webhook (/api/whatsapp/webhook)
    participant DB as PostgreSQL DB
    participant WS as Standalone WebSocket Server
    participant Dash as Staff Dashboard (UI)

    Guest->>Webhook: Send WhatsApp message (Text/Media)
    Webhook-->>Guest: HTTP 200 OK (Fast Ack)
    
    Webhook->>DB: Check Guest phone & load active Conversation
    Webhook->>DB: Insert Inbound Message (Status: pending)
    Webhook->>WS: Post new message payload
    WS->>Dash: Broadcast `new_message` to hotel room
    Dash->>Dash: Render message bubble instantly (UI updated)

    Note over Webhook: If responder_mode == 'ai'
    Webhook->>DB: Fetch RAG embeddings context
    Webhook->>Webhook: Call LLM Gateway
    Webhook->>DB: Log outbound message & token logs
    Webhook->>Guest: Meta Graph API HTTP POST message
    Webhook->>WS: Post AI message payload
    WS->>Dash: Broadcast `new_message` to hotel room
```

---

## 8. Environment Variables List

### Web App (`web-app/.env`)
```bash
# Next.js Server config
NEXTAUTH_SECRET="your-nextauth-jwt-secret-string-here"
NEXTAUTH_URL="http://localhost:3000"

# Database connection
DATABASE_URL="postgresql://postgres:password@localhost:5432/radha_ai?schema=public"

# AI Integrations
OPENAI_API_KEY="sk-proj-..."
GEMINI_API_KEY="AIzaSy..."

# WhatsApp Cloud API Config
WHATSAPP_TOKEN="EAAG..."
WHATSAPP_PHONE_NUMBER_ID="1234567890"
WHATSAPP_VERIFY_TOKEN="your_custom_secure_verify_token_here"
WHATSAPP_DEV_MODE="true" # Set to true to bypass sending real WhatsApp API requests

# WebSocket Server URI
NEXT_PUBLIC_SOCKET_SERVER_URL="http://localhost:4000"
```

### WebSocket Server (`websocket-server/.env`)
```bash
PORT=4000
REDIS_URL="redis://localhost:6379" # Needed for Socket.IO scaling
JWT_SECRET="your-nextauth-jwt-secret-string-here" # Must match NextAuth secret to verify tokens
```

---

## 9. Deployment Topology Diagram

```mermaid
flowchart TD
    subgraph Meta [Meta Cloud Infrastructure]
        WhatsApp[WhatsApp Cloud API Services]
    end

    subgraph Vercel [Vercel Edge Platform]
        WebApp[Next.js 15 Web Application]
        Routes[API Route Handlers]
        WebApp --- Routes
    end

    subgraph Render [Render/Fly.io Containers]
        WSServer[Node.js + TS Socket.IO WebSocket Server]
    end

    subgraph Supabase [Supabase Cloud]
        Postgres[PostgreSQL with pgvector]
        Storage[Supabase Storage Buckets]
    end

    subgraph Models [AI Provider Gateways]
        OpenAI[OpenAI Gateway]
        Gemini[Gemini Gateway]
    end

    WhatsApp <-->|Webhooks & Graph API| Routes
    WSServer <-->|Socket.IO Connections| WebApp
    Routes <-->|Store / Retrieve Chunks| Postgres
    Routes <-->|Upload Docs / Fetch Media| Storage
    Routes <-->|Query LLM APIs| Models
```

---

## 10. Verification Audits

* **No Circular Dependencies**: 
  - Standard layered architecture is strictly enforced: `types` have no imports; `lib/db/` is isolated; `lib/ai/` does not import route handlers or RAG parsers; `lib/rag/` acts upstream of AI models.
* **No Duplicate Modules**:
  - Global functionalities are decoupled into standard directories (`lib/ai/gateway.ts` handles all model routing, and formatting matches standard outputs).
* **No Overlapping Responsibilities**:
  - API Routes handle business logic and db writes.
  - The WebSocket server is stateless, managing room routing, validation, and real-time broadcasts.
* **Multi-Tenant Isolation**:
  - Validated via database RLS policy checks and Next.js middleware token checks.
* **RBAC Enforced**:
  - Route permissions are mapped against roles dynamically in `middleware.ts`.
* **Future Mobile App Compatibility**:
  - API endpoints speak Standard JSON. NextAuth JWT can be parsed or verified using the `JWT_SECRET` key by any external React Native or mobile client.
  - Socket.IO relies on standard event namespaces, which are fully supported by mobile client libraries.
