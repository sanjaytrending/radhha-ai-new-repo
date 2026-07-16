# PRODUCTION INFRASTRUCTURE AUDIT — Radha AI
**Phase 1 / 8 · Enterprise Production Hardening Program**
**Date:** 2026-07-16
**Scope:** Validate and certify the production deployment topology, hosting, runtime, edge/middleware, database connectivity, WebSocket tier, and overall infrastructure resilience on the live `https://radhha-ai-new-repo.vercel.app` deployment.
**Constraint:** No existing application functionality was modified. Only additive, config-only hardening was applied (Sentry wiring, see Report 5).

---

## 1. Executive Summary

| Dimension | Verdict |
|---|---|
| Hosting platform (Vercel) | ✅ IMPLEMENTED |
| Edge middleware / security headers | ✅ EXCELLENT |
| TLS / HSTS | ✅ STRONG (A+ class) |
| Database connectivity (Supabase) | ⚠️ PARTIAL — works but via PgBouncer not reachable from Vercel |
| Redis cache layer | ❌ MISSING — Redis not provisioned on Vercel prod |
| WebSocket tier (Railway) | ✅ UP |
| Background job scheduler | ✅ UP |
| Compute headroom | ⚠️ CONSTRAINED — 2 DB connections / compute max |

**Overall:** The application is deployed on a modern, well-configured Vercel + Railway + Supabase stack with best-in-class edge security headers. Two infrastructure gaps must be closed before true enterprise scale: (1) **Redis is not provisioned** on Vercel production (rate-limiting/caching are in degraded fallback), and (2) **PgBouncer is not reachable** from the Vercel serverless runtime, so every request opens a direct Postgres connection against a tight 2-connection ceiling.

---

## 2. Deployment Topology (Verified Live)

```
Browser / WhatsApp / Channel webhooks
        │  HTTPS (TLS 1.3, HSTS)
        ▼
Vercel Edge Network ── proxy.ts (Edge Middleware: security headers, CSRF, rate-limit, bot-detect)
        │
        ├──► Next.js 16 (Turbopack) App Router  [nodejs runtime, Node 24.x]
        │         ├──► Supabase Postgres  (direct TCP, NO pgbouncer)   [DB UP 406ms]
        │         ├──► Redis  (NOT PROVISIONED → fallback no-op)        [DOWN]
        │         └──► Scheduler / Queue workers (in-process)           [UP]
        │
        └──► Railway WebSocket Server (port 4000, /health)             [UP]
                  └──► Supabase Postgres (direct) + Redis pub/sub (fallback in-memory)
```

**Monorepo config (`.vercel/project.json`):** `rootDirectory: "web-app"`, `nodeVersion: "24.x"` — confirmed.
**Vercel Project:** `radhha-ai-new-repo` (org `jjelevate`). Production URL verified reachable.

---

## 3. Live Health Probe (https://radhha-ai-new-repo.vercel.app/api/health)

Captured 2026-07-16:

| Component | Status | Latency | Notes |
|---|---|---|---|
| database | ✅ UP | 406 ms | Direct Supabase Postgres |
| pgbouncer | ❌ DOWN | timeout | Port 6433 not reachable from Vercel runtime |
| redis | ❌ DOWN | — | Not provisioned (reconnect_count 0) |
| websocket | ✅ UP | — | Railway WS server healthy |
| scheduler | ✅ UP | — | Background job worker running |
| ai_providers | ⚠️ DEGRADED | — | One or more LLM providers failing/rate-limited |
| supabase | ⏭️ BYPASSED | — | Direct DB used instead of Supabase pooler |
| knowledge_pipeline | ⚠️ empty | — | No documents ingested yet |

---

## 4. Findings

### 4.1 Edge Middleware & Security Headers — ✅ IMPLEMENTED (Best-in-class)
`web-app/src/proxy.ts` runs as Edge middleware and emits a complete, modern header set:
- `Content-Security-Policy` with per-request `nonce` + `report-uri` (live-verified)
- `Strict-Transport-Security: max-age=63072000; includeSubDomains; preload`
- `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`
- `Cross-Origin-Opener-Policy`, `Cross-Origin-Embedder-Policy`, `Cross-Origin-Resource-Policy`
- `Permissions-Policy`, `Referrer-Policy`

This is enterprise-grade and requires no further work.

### 4.2 TLS / HSTS — ✅ STRONG
HTTPS enforced end-to-end; HSTS with 2-year max-age + preload + includeSubDomains verified on every response.

### 4.3 Database Connectivity — ⚠️ PARTIAL
- Postgres is reachable and healthy (406 ms). ✅
- **PgBouncer pooler is unreachable** from the Vercel serverless runtime (port 6433 times out). The app falls back to a direct Supabase connection. ✅ functional, ❌ not using pooling.
- **Critical constraint:** Supabase compute allows a **maximum of 2 database connections per compute**. With direct connections (no pooler) and serverless concurrency, this is a hard ceiling. Combined with `connectionTimeoutMillis: 3000` and a 2s PgBouncer probe timeout (already added in prior login fixes), the app survives but under heavy concurrency will queue/timeout at the DB layer.

### 4.4 Redis Cache Layer — ❌ MISSING
`redis` status is `DOWN` in production. `web-app/src/lib/redis/cache.ts` and `rate-limiter.ts` implement a graceful fallback (in-memory / DB-backed) so the app does not crash, but:
- Rate limiting on edge middleware is effectively **no-op** (DbRateLimiter requires DB, unavailable on edge → fails closed / skips).
- Caching is a no-op → every request hits the DB.
- WebSocket pub/sub uses in-memory adapter → **single-replica only**; multi-replica WS deployments will fail to broadcast across instances.

### 4.5 WebSocket Tier — ✅ IMPLEMENTED
Railway-hosted WS server (`websocket-server/railway.toml` + Dockerfile) exposes `/health` and is UP. Uses `redis-adapter` (falls back to in-memory when Redis absent). Supports `socket-token` auth.

### 4.6 Background Job Scheduler — ✅ IMPLEMENTED
In-process worker (`src/lib/jobs/worker.ts`) is UP in prod; `recoverStuckJobs` + `processPendingJobs` use `SKIP LOCKED` for safe concurrency. A `/api/cron` route exists but is **not registered in `vercel.json` crons**, so it relies on an external trigger (or Vercel Cron if configured). See Report 5/6.

---

## 5. Before / After (this engagement)

| Item | Before | After |
|---|---|---|
| Sentry instrumentation | Configs present, unwired | ✅ Wired via `withSentryConfig` + `instrumentation.ts` (inert unless `SENTRY_DSN` set) |
| Edge headers | — | Verified live, no change needed |
| Redis | DOWN (unchanged) | No infra change possible from repo; flagged as action item |

---

## 6. Required Actions (Infrastructure)

| # | Action | Owner | Blocker? |
|---|---|---|---|
| I-1 | **Provision Redis** on Vercel (Upstash/Vercel KV) and set `REDIS_URL` | Infra (you) | ❌ blocks rate-limit/cache/WS-scale |
| I-2 | **Configure PgBouncer / Supavisor** pooler connection string for Vercel runtime, OR raise Supabase compute connection limit | Infra (you) | ❌ blocks scale past 2 conns |
| I-3 | Add `crons` array to `web-app/vercel.json` pointing at `/api/cron` (every 5 min) | Dev | ⚠️ recommended |
| I-4 | Set `SENTRY_DSN` (+ `SENTRY_ORG`/`SENTRY_PROJECT`) in Vercel env to activate error monitoring | Dev/Infra | ⚠️ recommended |

---

## 7. Certification Verdict

| Component | Certified? |
|---|---|
| Edge security / TLS | ✅ YES |
| App runtime (Vercel) | ✅ YES |
| WebSocket tier | ✅ YES (conditional on Redis for multi-replica) |
| DB connectivity | ⚠️ CONDITIONAL — functional but unscalable without I-2 |
| Cache / rate-limit | ❌ NOT CERTIFIED — requires I-1 |

**Phase 1 Status: CONDITIONAL PASS.** Infrastructure is production-grade for low/medium concurrency. Two external provisioning actions (I-1, I-2) are required to certify for enterprise scale. These require cloud-console access outside this repository and are owned by the infrastructure operator.
