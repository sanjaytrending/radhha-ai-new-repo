# Radha AI — Architecture Overview

This document provides a high-level technical overview of the Radha AI software topology, security model, data flow, and background architectures.

---

## 🏛️ Topology Overview

Radha AI is built as a highly secure, multi-tenant system with two core service layers:

```
                  ┌──────────────────────┐
                  │   Next.js Frontend   │
                  │   (Port 3000 Web)    │
                  └──────────┬───────────┘
                             │ (REST & NextAuth)
                             ▼
┌────────────────────────┐  ┌────────────────────────┐
│   WebSocket Server     │  │   PostgreSQL Database  │
│   (Port 4000 PubSub)   ├──┼─► (Row-Level Isolation)│
└────────────────────────┘  └────────────────────────┘
            ▲                           ▲
            │                           │
            └─────────── Redis ─────────┘
                    (Message Broker)
```

1. **Next.js Web Portal (`web-app`)**:
   - Serving the dashboard interface, hotel analytics, staff administration panels, and webhook reception endpoints.
   - Database operations are executed server-side via Node-Postgres connection pools.
2. **WebSocket Gateway Server (`websocket-server`)**:
   - Manages live active connections for front-desk staff.
   - Provides instant push updates for incoming guest inquiries, agent classification status changes, and room service requests.
   - Uses **Redis** as a pub/sub broker to sync events across multiple instances.

---

## 🔒 Multi-Tenancy & Row-Level Security (RLS)

Tenant isolation is enforced strictly at the database layer using PostgreSQL Row-Level Security policies. 

### 1. Connection Isolation
- All tables contain a `hotel_id` or `agency_id` column to identify ownership.
- Direct table access is restricted. Connection queries pass through a tenant session initialization:
  ```sql
  SET LOCAL app.current_hotel_id = 'target-tenant-uuid';
  ```
- Any subsequent `SELECT`, `UPDATE`, or `DELETE` query is filtered automatically by the Postgres engine to match only the session's tenant ID.

### 2. Tenant Context Bypass
- Background processes (like billing jobs or webhook receivers) connect using the Postgres superuser role (`postgres`) and explicitly bypass RLS constraints to perform cross-tenant operations safely.

---

## 🧠 Conversational AI Engine & Ingestion Pipeline

Radha AI utilizes a custom AI agent gateway routing system:

```
Guest Message
     │
     ▼
API Webhook (WhatsApp/SMS)
     │
     ▼
RAG Pipeline (Embeddings via pgvector & Cosine Distance)
     │
     ▼
AI Gateway (Groq -> Gemini -> OpenAI -> Grok)
     │
     ▼
Outbound Dispatcher (Real WhatsApp API or Local Console)
```

1. **RAG Context Retrieval**:
   - Guest queries generate a vector representation of length 1536 (using OpenAI text-embeddings or Gemini).
   - A SQL query computes the cosine distance using the `pgvector` operator (`<=>`) against the `embeddings` table to fetch relevant hotel documentation, room policies, and check-in times.
2. **AI Model Fallback Routing**:
   - Requests are sent to the active LLM provider.
   - If the active provider fails (rate limit, API down, key expired), the gateway automatically falls back sequentially: **Groq** ➔ **Gemini** ➔ **OpenAI** ➔ **Grok**.
   - In local development, if keys are missing, the gateway catches the request and generates a simulated response.

---

## ⏰ Background Jobs & Scheduling (Trigger.dev v4)

Asynchronous tasks, billing checks, and data retention policies are managed via **Trigger.dev v4**:

- **Cron Triggers**:
  - `hourly-monitoring`: Performs health checkups on active LLM gateways.
  - `daily-billing`: Auto-renews active subscriptions, invoices hotels, and flags overdue balances.
  - `daily-compliance`: Performs data retention sweeps and auto-renews Let's Encrypt certificates.
- **Workers**:
  - Offloads long-running AI calls, bulk email dispatches, and webhook retries from the main web server thread to preserve frontend performance.
