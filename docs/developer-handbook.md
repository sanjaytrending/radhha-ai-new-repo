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


---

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

# Radha AI — Code Standards

## TypeScript & Type Safety

- **Strict mode**: Always use strict TypeScript (`strict: true` in tsconfig)
- **No `any`**: Prefer `unknown` + type guards; use `any` only as last resort with `// eslint-disable-next-line` and justification
- **Explicit returns**: All functions must have explicit return types (not inferred)
- **Zod for runtime**: All API inputs validated with Zod schemas
- **No type assertions**: Avoid `as Type`; use type guards or zod parsing

```ts
// GOOD
function processGuest(input: unknown): Guest {
  const schema = z.object({ name: z.string(), email: z.string().email() });
  return schema.parse(input);
}

// BAD
function processGuest(input: any): any { return input; }
```

## Naming Conventions

| Convention | Example |
|------------|---------|
| Files/directories: kebab-case | `guest-service.ts`, `user-preferences/` |
| Functions/variables: camelCase | `getGuestById()`, `isValidEmail` |
| Classes/types/interfaces: PascalCase | `GuestService`, `CreateGuestInput` |
| Constants: UPPER_SNAKE_CASE | `MAX_RETRY_COUNT` |
| Database columns: snake_case | `hotel_id`, `created_at` |
| React components: PascalCase | `GuestProfile`, `MessageList` |
| API routes: kebab-case | `api/guest-preferences/route.ts` |

## SQL Standards

- **All queries scoped by `hotel_id`** — even read-only
- **Parameterized queries only** — never string interpolation for values
- **Use `$1, $2`** positional parameters with `pg` client
- **RLS policies must be per-table** — never rely on application-layer filtering alone
- **Migrations are additive only** — never modify existing migrations after merge

```ts
// GOOD
await db.query(
  'SELECT * FROM guests WHERE hotel_id = $1 AND id = $2',
  [hotelId, guestId]
);

// BAD
await db.query(`SELECT * FROM guests WHERE id = ${guestId}`);
```

## Error Handling

- Use `Result<T, E>` pattern for business logic (return `{ ok: true, data }` or `{ ok: false, error }`)
- API routes: return structured errors with status codes
- Trigger tasks: throw on unrecoverable errors, return `{ ok: false, error }` on expected failures
- Log all errors via Pino logger with structured context

```ts
type Result<T, E = Error> = 
  | { ok: true; data: T }
  | { ok: false; error: E };
```

## Testing Standards

- Unit tests: Vitest, colocated with source as `*.test.ts`
- E2E tests: Playwright, in `tests/e2e/`
- Security tests: In `tests/security/`
- Coverage target: 80%+ for `src/lib/`
- Mock external services: never call real APIs in unit tests

## Git Conventions

- **Branch naming**: `type/description` (e.g., `feat/guest-preferences`, `fix/rate-limit`)
- **Commit messages**: Conventional commits (`feat:`, `fix:`, `chore:`, `docs:`, `refactor:`)
- **No direct pushes to main/master** — always use PRs
- **One concern per commit** — atomic, focused changes


---

# AI Workflow Standards

## Purpose
Define the operational rules and verification gates that all AI coding agents must follow when working on this codebase. These standards prevent architectural drift, enforce security boundaries, and maintain code quality.

## Scope
Applies to all AI agents (Claude, GPT, Copilot, etc.) modifying any file in this repository.

---

## 1. Task Execution Rules

### 1.1 One Task at a Time
- Complete one task fully before starting another
- "Fully" means: code written, tests added, type-checked, linted
- Do not pre-emptively fix unrelated issues discovered during a task

### 1.2 Never Rewrite Unrelated Files
- Only modify files directly required by the current task
- If a file needs changes outside scope, document it and flag for separate task
- Exception: propagating a rename or type change that would break compilation

### 1.3 Preserve Architecture
- Do not change the two-server topology (Next.js + WebSocket)
- Do not change routing patterns (App Router API routes)
- Do not change data flow directions
- Do not change the AI provider gateway pattern

### 1.4 Preserve RLS
- Never bypass Row-Level Security
- Never remove `hotel_id` filters
- Never grant `BYPASSRLS` to application roles
- Every query must be scoped by `hotel_id`

### 1.5 Preserve APIs
- Never remove or rename existing API endpoints
- Never change response shapes of existing endpoints
- Never change request schemas of existing endpoints
- Additions only — new fields, new endpoints

### 1.6 Preserve Authentication
- Never expose endpoints without auth checks
- Never weaken existing auth controls
- Never remove session validation
- Never bypass CSRF protection on mutation endpoints

### 1.7 Verify Before Modifying
- Read the full file before editing
- Understand import dependencies
- Check for existing tests
- Check RLS policies on affected tables
- Verify no duplicate functionality exists

---

## 2. Mandatory Pre-Task Checklist

Before writing any code, confirm:

```
[ ] Read the task description fully
[ ] Read all files that will be modified
[ ] Checked context/ for relevant architecture docs
[ ] Checked skills/ for relevant workflow guides
[ ] Checked existing tests for affected modules
[ ] Verified no duplicate functionality
[ ] Understood RLS implications
[ ] Understood API contract implications
```

---

## 3. Code Generation Standards

### 3.1 TypeScript
- Strict mode enforced
- Explicit return types on all functions
- Zod schemas for all API inputs
- No `any` type (use `unknown` + type guards)

### 3.2 SQL
- Parameterized queries only
- All queries scoped by `hotel_id`
- RLS policies on every tenant table
- Additive migrations only

### 3.3 Error Handling
- Structured `Result<T, E>` pattern for business logic
- Pino logger for all error logging
- No `console.log` in production code

### 3.4 Testing
- Unit tests for all new logic (Vitest)
- E2E tests for critical user flows (Playwright)
- Security tests for auth/RLS boundaries
- 80%+ coverage target for `src/lib/`

---

## 4. Verification Gates

Every AI-generated change must pass:

### Gate 1: Static Analysis
```bash
tsc --noEmit        # No type errors
eslint .            # No lint errors
```

### Gate 2: Tests
```bash
vitest run          # All tests pass
```

### Gate 3: Security
```bash
# RLS policies intact
# Auth checks present on new endpoints
# No secrets exposed
# No BYPASSRLS granted
```

### Gate 4: Architecture
```
# No architectural drift:
  - Server topology preserved
  - API contracts preserved
  - Data flow preserved
  - RLS policies preserved
```

---

## 5. Prohibited Patterns

| Pattern | Why |
|---------|-----|
| `client.defineJob()` | Trigger.dev v2 — use v4 `task()` |
| `Promise.all(triggerAndWait(...))` | Not supported by Trigger.dev |
| Direct `BYPASSRLS` | Security violation |
| `DROP COLUMN` in migration | Breaking change |
| `any` type without justification | Type safety violation |
| `console.log` in production | Use Pino logger |
| String interpolation in SQL | SQL injection risk |

---

## 6. Enforcement

These standards are enforced at these points:

1. **Pre-commit**: Gitleaks scans for secrets
2. **CI**: Lint, type-check, test, security test, build
3. **Code review**: Architecture validation, RLS audit
4. **PR merge**: All CI checks must pass

---

## 7. Escalation

If an AI agent encounters ambiguity or conflict between these standards and a task requirement:
1. Default to these standards
2. Document the conflict in a comment
3. Flag for human review


---

# Radha AI — UI Design System

## Tech Stack
- Next.js 16 App Router (React Server Components by default)
- Tailwind CSS 4 (utility-first)
- Framer Motion (animations)
- Lucide React (icons)
- ThemeProvider (theme context wrapper)

## Component Architecture

```
src/components/
  dashboard/    # Dashboard-specific components
  operations/   # Operations panel components
  ui/           # Shared primitives (buttons, inputs, cards, modals)
```

### Rules
- Server Components by default — only add `"use client"` when interactivity is needed
- Shared UI components go in `src/components/ui/`
- Page-specific components are co-located with the page
- Forms use controlled components with state management

## Layout

- **Root layout** (`src/app/layout.tsx`): ThemeProvider + global styles
- **Dashboard layout**: Sidebar navigation + header + content area
- **Operations layout**: Split-panel (chat + details)
- **Super admin layout**: Full-width management interface

## Theme

- Dark mode enabled via ThemeProvider
- Tailwind CSS 4 dark mode: `dark:` variant
- CSS variables for theme colors in `globals.css`

## Responsive Breakpoints (Tailwind defaults)
- `sm`: 640px (mobile landscape)
- `md`: 768px (tablet)
- `lg`: 1024px (desktop)
- `xl`: 1280px (wide desktop)
- `2xl`: 1536px (ultra-wide)

## Accessibility
- Semantic HTML (nav, main, section, article, aside)
- ARIA labels on interactive elements
- Focus management for modals and dialogs
- Color contrast meeting WCAG AA
- Keyboard navigation support

## Animation (Framer Motion)
- Page transitions: fade + slide
- Modal/drawer: scale + opacity
- Loading states: skeleton pulse
- Toast notifications: slide from top-right
- Micro-interactions: hover scale on cards

## State Management
- Server state: React Server Components / Server Actions
- Client state: React hooks (useState, useReducer, useContext)
- Real-time state: Socket.IO via socket.io-client
- Form state: Controlled components + Zod validation
