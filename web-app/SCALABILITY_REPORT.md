# SCALABILITY REPORT — Radha AI
**Phase 6 / 8 · Enterprise Production Hardening Program**
**Date:** 2026-07-16
**Scope:** Validate the system's ability to scale to enterprise concurrency: connection pooling, database indexing, job queue/worker model, WebSocket scaling, caching, and horizontal scale characteristics.
**Constraint:** No functionality changed. Indexes and RLS already present in migrations (verified). Remaining gaps are infra-provisioning + config.

---

## 1. Executive Summary

| Dimension | Status |
|---|---|
| Database indexing | ✅ PRESENT (022, 024) |
| Connection pooling | ❌ BLOCKED — Supabase 2-conn/compute ceiling, no reachable pooler |
| Job queue / worker (SKIP LOCKED) | ✅ IMPLEMENTED |
| WebSocket horizontal scale | ❌ NEEDS Redis (currently single-replica) |
| Caching tier | ❌ NEEDS Redis (currently no-op) |
| Stateless app (Vercel) | ✅ auto-scales |
| Cron scheduling | ⚠️ route exists, not registered in vercel.json |

**Overall:** The application code is written to scale (stateless serverless, SKIP LOCKED workers, index-covered queries, Redis-adapter WS). The **hard ceiling is the database connection limit** (2 connections per Supabase compute) combined with the absence of a reachable connection pooler and Redis. This is the single most important scalability blocker.

---

## 2. Database Connection Limit — ❌ CRITICAL BLOCKER

- Live health confirms **PgBouncer unreachable** from Vercel; the app uses a direct Postgres connection.
- Supabase enforces **max 2 database connections per compute**. Each Vercel serverless invocation can open a connection; under concurrent load the pool exhausts immediately → `connectionTimeoutMillis: 3000` then request failures.
- This caps real concurrency at **~2 simultaneous DB-backed requests** regardless of how many Vercel instances run.

**Remediation (owner action, infra):**
- Provision **Supavisor / PgBouncer reachable from Vercel** (transaction mode) and point the DB URL at the pooler (Report 1, I-2). This multiplies effective concurrency 10–100×.
- OR upgrade Supabase compute tier to raise the connection ceiling.
- Keep `connectionTimeoutMillis: 3000` and the 2 s health probe (already in place) as safety valves.

## 3. Database Indexing — ✅ PRESENT

Verified migrations:
- `022_missing_indexes.sql`: conversations(updated_at), messages(timestamp), bookings(status), guests(phone).
- `024_scale_ready_indexes.sql`: bookings(room,dates), room_blocks(room,dates), user_sessions(user_id), conversations(guest_id), payments(booking_id), booking_history(booking_id, user_id).

Hot paths are index-covered. No additional indexes required at this time; monitor `EXPLAIN` on slow queries via the slow-query log (Report 5, §2).

## 4. Job Queue / Worker — ✅ IMPLEMENTED

`src/lib/jobs/worker.ts` runs an in-process worker using `SKIP LOCKED` claim semantics (`recoverStuckJobs` + `processPendingJobs`), making it safe under concurrency and crash recovery. `background_jobs` table drives the queue. This scales with DB throughput (subject to §2 ceiling).

**Cron:** `api/cron/route.ts` exists and is protected, but **not registered in `vercel.json` `crons`**. For reliable scheduled execution on Vercel, add:
```json
{ "crons": [ { "path": "/api/cron", "schedule": "*/5 * * * *" } ] }
```
(Recommended, config-only, non-breaking.)

## 5. WebSocket Scaling — ❌ NEEDS REDIS

`websocket-server` uses `redis-adapter` for multi-instance pub/sub but falls back to in-memory when Redis is absent (Report 1). With a single Railway replica this works; **horizontal WS scaling requires Redis** (I-1). Without it, additional WS replicas cannot broadcast messages across instances.

## 6. Caching — ❌ NEEDS REDIS

`src/lib/redis/cache.ts` is a no-op without Redis. Dashboard/analytics/conversation reads hit the DB every time, amplifying the §2 connection pressure. Provisioning Redis (I-1) offloads read traffic and improves p95 latency under load.

## 7. Horizontal App Scaling — ✅

Vercel serverless auto-scales instances; the app is stateless except for in-process scheduler/WS (which are intentionally single-instance by design). Statelessness means app-tier scaling is not a bottleneck — the bottleneck is purely the shared DB + Redis (§2, §5, §6).

---

## 8. Before / After

| Item | Before | After |
|---|---|---|
| Index coverage | present | ✅ verified, no change needed |
| Connection pooling | direct, 2-conn ceiling | ❌ unchanged (infra action I-2) |
| WS/Redis scale | single-replica | ❌ unchanged (infra action I-1) |
| Cron registration | absent | ⚠️ fix recommended (§4) |

---

## 9. Certification Verdict

| Dimension | Certified? |
|---|---|
| Indexing | ✅ YES |
| Worker model | ✅ YES |
| Stateless app scale | ✅ YES |
| Connection pooling | ❌ NO — 2-conn ceiling |
| WS multi-replica | ❌ NO — needs Redis |
| Cache scale | ❌ NO — needs Redis |

**Phase 6 Status: CONDITIONAL PASS (code) / NOT CERTIFIED (infra).** The code is scale-ready. Enterprise concurrency certification is blocked on two infra actions: provision a reachable DB pooler (I-2) and Redis (I-1). Add `vercel.json` crons (§4) for scheduled jobs.
