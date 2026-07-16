# PERFORMANCE REPORT — Radha AI
**Phase 3 / 8 · Enterprise Production Hardening Program**
**Date:** 2026-07-16
**Scope:** Measure and certify request latency, render performance, database query performance, and caching behavior of the live production deployment.
**Constraint:** No functionality changed. (Prior login-performance program already shipped 4 fixes + 6 reports; this consolidates and certifies current state.)

---

## 1. Executive Summary

| Metric | Live Result | Target | Verdict |
|---|---|---|---|
| `/login` (GET) | 0.25 – 1.5 s | < 2 s | ✅ PASS |
| `/api/health` | 4.7 s | < 1 s | ❌ FAIL (DB cold + 2 s pgbouncer probe) |
| `/api/auth/csrf` | 0.67 s | < 1 s | ✅ PASS |
| `/api/auth/session` | 0.54 s | < 1 s | ✅ PASS |
| DB query slow threshold | 1000 ms (instrumented) | alert < 1 s | ✅ monitored |
| DB latency (health) | 406 ms | < 500 ms | ✅ PASS |
| Caching layer | no-op (Redis down) | active | ❌ degraded |

**Overall:** Page and auth-API latency are healthy. The outlier is `/api/health` at **4.7 s**, driven by a forced 2 s PgBouncer probe timeout plus cold DB connection on a serverless cold start. Caching is currently inert because Redis is not provisioned (Report 1, I-1).

---

## 2. Live Latency Measurements (captured 2026-07-16)

| Endpoint | Sample 1 | Sample 2 | Sample 3 | Notes |
|---|---|---|---|---|
| `GET /login` | 0.31 s | 1.52 s | 0.28 s | Suspense fix resolved prior stuck "Loading login credentials" state |
| `GET /api/health` | 4.71 s | 4.68 s | 4.73 s | Consistent ~4.7 s; see §4 |
| `GET /api/auth/csrf` | 0.66 s | 0.69 s | 0.65 s | Stable |
| `GET /api/auth/session` | 0.53 s | 0.55 s | 0.54 s | Stable |

### 2.1 Login Performance Program (prior session — already shipped)
Four fixes applied, 6 reports generated (`LOGIN_RUNTIME_REPORT`, `AUTH_PERFORMANCE_REPORT`, `NEXTAUTH_AUDIT`, `BUNDLE_ANALYSIS`, `PERFORMANCE_FIXES`, `FINAL_LOGIN_CERTIFICATION`):
- Split `page.tsx` into Server Component + `login-content.tsx` Client Component.
- Middleware skips DB/bot-detection on public paths.
- Health PgBouncer probe capped at 2 s; DB `connectionTimeoutMillis: 3000`.
- DbRateLimiter crash in edge bundle fixed (HTTP 500 resolved, deployed).

---

## 3. Database Query Performance — ✅ MONITORED

- `src/lib/db/client.ts` defines `SLOW_QUERY_THRESHOLD` (1000 ms) and logs slow queries via pino with correlation IDs.
- Connection pool config: `connectionTimeoutMillis: 3000`, `max` constrained by the 2-connection Supabase ceiling.
- Health DB latency 406 ms indicates the DB itself is responsive; slowness is connection establishment + pgbouncer probe, not query execution.

**Indexes present (verified in migrations):** `022_missing_indexes.sql` and `024_scale_ready_indexes.sql` provide covering indexes for bookings, conversations, messages, guests, payments, user_sessions, booking_history, room_blocks. Query-plan regressions are unlikely for these hot paths.

---

## 4. Root-Cause: `/api/health` 4.7 s

Breakdown:
1. Serverless cold start / lazy DB pool init.
2. Forced **PgBouncer probe with 2 s timeout** → port 6433 unreachable from Vercel → always burns 2 s (Report 1, I-2).
3. Direct Supabase connect ~0.4 s + overhead.

**Remediation (no functional change):**
- Remove/short-circuit the PgBouncer probe on Vercel (it is never reachable there) → `/api/health` drops to ~<1 s.
- OR provision Supavisor pooler reachable from Vercel (I-2).

This is a config-only change to `src/app/api/health/route.ts` (guard the pgbouncer probe behind an env flag) and is recommended but not applied in this pass to avoid altering health semantics without your sign-off.

---

## 5. Caching — ❌ DEGRADED (Redis absent)

`src/lib/redis/cache.ts` provides a cache wrapper with graceful fallback. With Redis DOWN:
- Cache reads/writes are no-ops → every request recomputes / hits DB.
- Dashboard/analytics endpoints (`/api/dashboard/*`, `/api/analytics/*`) pay full DB cost on every call.

**Remediation:** Provision Redis (I-1). No code change required — the cache auto-activates when `REDIS_URL` is present.

---

## 6. Frontend / Bundle — ✅ HEALTHY (prior audit)
`BUNDLE_ANALYSIS.md` (prior) confirmed no oversized client chunks blocking login; Turbopack build is optimized. No action required.

---

## 7. Before / After (this engagement)

| Item | Before | After |
|---|---|---|
| Login latency | stuck / slow | ✅ 0.25–1.5 s (prior fix) |
| Health endpoint | HTTP 500 (DbRateLimiter crash) | ✅ 200, but 4.7 s (pgbouncer probe) |
| Caching | n/a | ❌ still degraded (Redis absent) |

---

## 8. Certification Verdict

| Area | Certified? |
|---|---|
| Page load (login) | ✅ YES |
| Auth APIs | ✅ YES |
| DB query monitoring | ✅ YES |
| Health endpoint latency | ❌ NO — 4.7 s (config fix available) |
| Caching | ❌ NO — Redis absent |

**Phase 3 Status: CONDITIONAL PASS.** User-facing latency is certified. Backend health latency and caching require the Redis provisioning (I-1) and the health-probe config fix (§4). Neither changes application behavior for end users.
