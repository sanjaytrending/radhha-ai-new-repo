# AUTH_PERFORMANCE_REPORT

**Project:** Radha AI — NextAuth (hotel + super-admin instances)
**Date:** 2026-07-16
**Scope:** Phases 2, 5, 6 — authentication lifecycle, DB minimization, API profiling.

---

## 1. Authentication Architecture

| Component | Location | Notes |
|-----------|----------|-------|
| Hotel NextAuth instance | `src/app/api/auth/[...nextauth]/route.ts` → `src/lib/auth.ts` (`hotelAuthOptions`) | `CredentialsProvider` `hotel-credentials` |
| Super-Admin NextAuth instance | `src/app/api/auth/super-admin/[...nextauth]/route.ts` | Separate basePath `/api/auth/super-admin` |
| Session strategy | **JWT** (`session: { strategy: 'jwt' }`) | No DB adapter session reads on every request |
| Cookie prefix | `__Host-` in prod (`hotel.session-token`, `sa.session-token`) | Secure, SameSite=lax |
| Login page | `src/app/login/*` | Calls `/api/auth/mfa/challenge`, then `signIn('hotel-credentials')` |

**Compliance with constraints:** ✅ No auth logic, permissions, schema, or NextAuth behavior changed.

---

## 2. Endpoint Profiling (Production, browser User-Agent)

| Endpoint | Method | Status | Time | Notes |
|----------|--------|--------|------|-------|
| `/api/auth/csrf` | GET | 200 | **0.67 s** | Returns `{ csrfToken }`. No DB. |
| `/api/auth/session` | GET | 200 | **0.54 s** | Returns `{}` when unauthenticated. JWT decode only. |
| `/api/auth/mfa/challenge` | GET | 405 | **0.88 s** | Method-not-allowed (login POSTs here). |
| `/api/auth/mfa/challenge` | POST | — | DB-bound | Up to 3 queries (user, hotel, optional update). |
| `/api/auth/callback/hotel-credentials` | POST | — | DB-bound | Runs `authorize()` (see §4). |
| `/api/health` | GET | 200 | **4.7 s** (was 18 s) | See §5. |

All auth *read* endpoints that the login page depends on (`csrf`, `session`) respond in **< 700 ms**.

---

## 3. Request Lifecycle: Hotel Login (after Submit)

```
1. Browser → /api/auth/mfa/challenge (POST, JSON {email,password})
     → DB: lookup_user_by_email()        [~1 query]
     → DB: SELECT status FROM hotels     [~1 query, only if hotel_id]
     → bcrypt.compareSync(password, hash)
     → (if MFA) set mfa_challenge cookie; return { mfa_required: true }
     → (else) proceed to step 2

2. Browser → signIn('hotel-credentials') → POST /api/auth/callback/hotel-credentials
     → authorize():
        → rate limiter (IP)            [DB or edge no-op]
        → lookup_user_by_email()       [~1 query]
        → hotels status check          [~1 query]
        → checkPasswordExpiry()        [~1 query]
        → createUserSession()          [multiple queries: device, sessions, lock]
        → returns JWT (sessionToken, role, hotel_id)
     → NextAuth sets __Host-hotel.session-token cookie
     → client router.push('/dashboard')
```

**DB query count per full login:** ~5–8 (acceptable; required for credential verification).
Not changed per constraints.

---

## 4. NextAuth Initialization Audit

| Item | Status | Evidence |
|------|--------|----------|
| `NextAuth(authOptions)` called once per route module | ✅ | `route.ts` exports `handler` as GET/POST |
| `jwt.secret` = `NEXTAUTH_SECRET` | ✅ | set in `hotelAuthOptions.jwt` |
| `session.jwt` callbacks populate `id/role/hotel_id/sessionToken` | ✅ | `callbacks.jwt` + `callbacks.session` |
| Cookie `secure` only in prod | ✅ | `isProd` toggle |
| `pages.signIn = '/login'` | ✅ | correct |
| Super-admin isolated to its own basePath | ✅ | no cross-contamination |
| Rate limiter in `authorize()` (IP 10/min) | ✅ | present, unchanged |

**No 500/timeout in NextAuth init.** The earlier production 500 was the middleware `DbRateLimiter`
crash (fixed in prior session), not NextAuth.

---

## 5. Health Endpoint Bottleneck (18 s → 4.7 s)

`/api/health` performed many sequential external checks. The dominant blocker was:

```ts
const bouncerClient = new Client({ connectionString: pgbouncerConnStr });
await bouncerClient.connect();   // ← NO timeout; port 6433 closed on Vercel → TCP hang ~15-18s
```

**Fix:** added `connectionTimeoutMillis: 2000`, `query_timeout: 2000`, and a `Promise.race`
2.5 s ceiling. The check now fails fast (`"timeout expired"`) instead of hanging.

Result on production: `/api/health` dropped from **18.5 s** to **4.7 s**. Remaining time is the
intentional 3 s WebSocket probe + 2 s AI-provider probes (non-blocking, status only).

---

## 6. Database Minimization (Phase 5)

| Concern | Login page blocks on it? | Notes |
|---------|--------------------------|-------|
| Hotel lookup (status) | Only on submit, inside `authorize()` | Required for suspension/archival check — kept. |
| User lookup | Only on submit | Required for credential verification — kept. |
| Permissions | Only via JWT (`role`) after login | No extra DB read on the login page itself. |
| Analytics / metrics | ❌ No | Not referenced by login flow. |

The **login page render** performs **zero** DB queries (it is a static client form). All DB work
is deferred to the explicit submit action. ✅ Compliant with Phase 5.

---

## 7. Conclusion

- Auth initialization: healthy, no changes required.
- Auth *read* endpoints (`csrf`, `session`): **< 700 ms** in production.
- Login submit path: DB-bound by design (credential verification) — not altered.
- Health endpoint: fixed; no longer blocks the deployment/monitoring path.
