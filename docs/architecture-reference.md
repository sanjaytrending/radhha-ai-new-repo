# Architecture Reference

_Auto-generated from context/ — do not edit directly_

## Project Overview

# Radha AI — Project Overview

## Vision
AI-native hotel operations platform that eliminates operational complexity through intelligent automation, unified communication, and predictive decision-making.

## Architecture Philosophy
- **Two-server topology**: Next.js web application for UI/API + standalone Express/Socket.IO server for real-time communication
- **No ORM**: Raw SQL via `pg` with custom read/write connection pooling
- **Multi-tenant SaaS**: Every table has `hotel_id` with Row-Level Security
- **AI Provider Gateway**: Unified abstraction over OpenAI, Gemini, xAI/Grok, Groq — configurable per hotel
- **Trigger.dev v4**: Background job orchestration for all async workflows

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Frontend | Next.js 16 + React 19 + Tailwind CSS 4 + Framer Motion |
| Backend | Next.js API routes + Trigger.dev v4 tasks |
| Real-time | Express + Socket.IO + Redis adapter |
| Database | PostgreSQL 16 + pgvector |
| AI Providers | OpenAI, Gemini, xAI/Grok, Groq |
| Auth | Next-Auth 4 + JWT + bcryptjs |
| Payments | Razorpay |
| Storage | Supabase |
| Email | Resend + Nodemailer |
| Monitoring | Sentry + Prometheus + Grafana |
| Validation | Zod |
| Logging | Pino |

## Repository Structure

```
/
  web-app/              # Next.js application (UI + API + Trigger tasks)
  websocket-server/     # Real-time server (Express + Socket.IO)
  context/              # Architectural source of truth
  scripts/              # DB backup, WAL archiving, secret rotation
  monitoring/           # Prometheus, Alertmanager, Grafana configs
  nginx/                # Nginx configuration
  docs/                 # Documentation
  .github/workflows/    # CI/CD pipelines
```

## Key Principles
1. **No breaking changes** — All work must be backward compatible
2. **RLS is sacred** — Row-Level Security must never be bypassed
3. **Tenant isolation** — Every query scoped by `hotel_id`
4. **AI-augmented, not AI-replaced** — AI assists human operators
5. **Specification-driven** — All engineering starts from documented specs


## Architecture

# Radha AI — Architecture

## System Topology

```
┌─────────────────────────────────────────────────────────────┐
│                         Internet                             │
└──────────┬────────────────────────────────┬──────────────────┘
           │ HTTPS                          │ WSS
           ▼                                ▼
┌─────────────────────┐        ┌──────────────────────────┐
│   Next.js 16 App     │        │  Express + Socket.IO     │
│   (web-app/)         │◄──────►│  (websocket-server/)     │
│                      │  HTTP  │                          │
│  • API Routes (34)   │        │  • Real-time messaging   │
│  • Server Components │        │  • Room-based events     │
│  • Trigger.dev tasks │        │  • JWT auth middleware   │
│  • RAG pipeline      │        │  • Redis adapter         │
└──────┬─────────┬─────┘        └──────────┬───────────────┘
       │         │                          │
       ▼         ▼                          ▼
┌──────────┐ ┌──────────┐           ┌──────────┐
│PostgreSQL│ │  Redis   │           │  Redis   │
│ +pgvector│ │ (Cache)  │           │ (Pub/Sub)│
└──────────┘ └──────────┘           └──────────┘
```

## Data Flow

### Hotel Provisioning
1. Super admin creates hotel → triggers `provisionHotelTask`
2. Task creates tenant schema, default data, WhatsApp account
3. Hotel activated → onboarding flow begins

### Guest Communication
1. Guest sends WhatsApp message → webhook received
2. Intent classified via AI gateway (conversation.ts)
3. Response generated via selected AI provider
4. Message sent via WhatsApp Cloud API
5. Conversation persisted with RLS

### Document Ingestion (RAG)
1. Document uploaded → `ingestDocumentTask` triggered
2. 6-stage pipeline: Validate → Extract → Chunk → Embed → Index → Notify
3. Embeddings stored in pgvector for semantic search

## Database Architecture
- 24+ tables with `hotel_id` foreign key
- Read/write splitting in `db/client.ts`
- Connection pooling with PgBouncer in production
- pgvector for embeddings with HNSW index

## Security Architecture
- Row-Level Security on all tenant tables
- Attribute-Based Access Control (ABAC)
- Role-Based Access Control (RBAC)
- TOTP multi-factor authentication
- CSRF protection on mutation endpoints
- Rate limiting per IP and per user
- Request validation with Zod schemas
- File upload sanitization via ClamAV
- Gitleaks pre-commit secret scanning

## AI Provider Gateway
- Unified interface in `src/lib/ai/gateway.ts`
- Supports: OpenAI, Gemini, xAI/Grok, Groq
- Configurable per-hotel (hotel-level API keys)
- Cost tracking via `ai_token_logs` table
- Fallback provider chains supported

## Background Jobs (Trigger.dev v4)
- Conversations: auto-rename titles
- Billing: auto-renew subscriptions, check overdue
- Campaigns: send scheduled campaigns
- Monitoring: check thresholds, compliance checks, retention jobs
- Pre-arrival: scheduled WhatsApp messages
- Corrections: AI response correction feedback loop


---

_Generated on 2026-07-13_
