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
