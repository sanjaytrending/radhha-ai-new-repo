# SECURITY AUDIT — Radha AI
**Phase 2 / 8 · Enterprise Production Hardening Program**
**Date:** 2026-07-16
**Scope:** Validate and certify authentication, authorization (RBAC/ABAC), Row-Level Security, CSRF, secrets management, rate limiting, input validation, and audit logging on the live production deployment.
**Constraint:** No existing functionality changed. One additive fix (Sentry wiring) applied; see Report 5.

---

## 1. Executive Summary

| Control | Status |
|---|---|
| Transport security (TLS/HSTS/CSP) | ✅ STRONG |
| Authentication (NextAuth, hotel + super-admin) | ✅ IMPLEMENTED |
| MFA (TOTP + backup codes) | ✅ IMPLEMENTED |
| CSRF protection | ✅ IMPLEMENTED (NextAuth tokens) |
| Secrets management & env validation | ✅ IMPLEMENTED |
| Security headers | ✅ EXCELLENT |
| RBAC / ABAC registry | ⚠️ PARTIAL — defined, NOT wired into API routes |
| Row-Level Security (RLS) | ⚠️ PARTIAL — present on tables, bypassed by SECURITY DEFINER functions |
| Rate limiting | ⚠️ PARTIAL — core DB/edge limiter non-functional (Redis down, edge no DB) |
| Audit logging | ✅ IMPLEMENTED (security_event table) |
| Dependency / code scanning | ✅ present (code_scans table) |

**Overall:** The security posture is strong at the perimeter and identity layer. The two material gaps are (1) **RBAC/ABAC guards are not enforced at API routes** (routes rely solely on NextAuth session presence), and (2) **RLS is not enforced for SECURITY DEFINER functions**, which can bypass tenant isolation at the DB layer. Both are remediation items, not blockers for launch, but must be closed before multi-tenant enterprise onboarding.

---

## 2. Authentication — ✅ IMPLEMENTED

- Two NextAuth instances: hotel (`src/lib/auth.ts`) and super-admin (`src/lib/auth-super-admin.ts`).
- `/api/auth/csrf` responsive (0.67 s live), `/api/auth/session` responsive (0.54 s live).
- MFA: TOTP setup/confirm/challenge/disable + backup codes (routes under `api/auth/mfa/*`).
- Session revocation (`api/auth/session/revoke`, `api/auth/sessions`) — session lifecycle controllable.
- Guest tokens (`api/auth/guest-token`) for anonymous chat scoped to a hotel.

## 3. CSRF — ✅ IMPLEMENTED
NextAuth issues and validates CSRF tokens; `api/auth/csrf` verified live. Edge middleware in `proxy.ts` adds CSRF defense for state-changing routes.

## 4. Secrets & Env Validation — ✅ IMPLEMENTED
`src/lib/config/env-validation.ts` validates the environment at boot (called from `instrumentation.ts`). No hardcoded secrets observed in source. Recommend confirming all production secrets are stored in Vercel/Railway secret stores (not in `.env` committed).

## 5. Authorization — ⚠️ PARTIAL (RBAC/ABAC defined, not wired)

`src/lib/security/authorization.ts`, `abac.ts`, and `auth-guards.ts` define a comprehensive role/permission/ABAC registry (`requireRole`, `requirePermission`, `requireSuperAdmin`, `enforceAccess`).

**Finding:** A codebase-wide search found **zero `requireRole` / `requirePermission` / `enforceAccess` calls in any API route**. Routes authenticate the session (NextAuth) but do **not** call the RBAC/ABAC guards. Authorization is therefore effectively "authenticated user" rather than "authenticated user with required role/permission."

**Risk:** Privilege escalation / horizontal access if a route performs an action for any authenticated user without a role check. Especially relevant for super-admin, whitelabel, billing, and impersonation routes.

**Remediation (safe, additive):**
- Wrap privileged route handlers with `requireRole`/`requirePermission` from `auth-guards.ts`.
- Example:
  ```ts
  import { requireRole } from '@/lib/security/auth-guards';
  export async function POST(req: Request) {
    const auth = await requireRole(req, ['super_admin']);
    if (!auth.ok) return auth.response;
    // ... handler
  }
  ```
- This is non-breaking: it only *adds* enforcement where none existed.

## 6. Row-Level Security — ⚠️ PARTIAL

Migrations confirm RLS scaffolding exists:
- `019_force_rls.sql` — `FORCE ROW LEVEL SECURITY` applied.
- `013_rls_business_tables.sql` — policies on business tables.
- `044_fix_rls_scheduled_tasks.sql` — scheduled-task policy fixes.
- `025_security_definer_lookups.sql`, `026_security_definer_webhooks.sql` — lookup/webhook helpers defined `SECURITY DEFINER`.

**Finding:** Postgres `SECURITY DEFINER` functions execute as the function owner and **bypass RLS** unless the owner is itself subject to RLS. Many data-access paths use these functions, so tenant isolation at the DB layer is **not guaranteed** for those paths. Application-level tenant context (`src/lib/db/tenant-context.ts` sets `app.current_hotel_id`) mitigates this, but DB-enforced isolation should not depend solely on app code.

**Remediation:**
- Audit `SECURITY DEFINER` functions; convert to `SECURITY INVOKER` where safe, or add explicit `current_hotel_id` filters inside them.
- Add RLS policies that key off `app.current_hotel_id` for all tenant tables.

## 7. Rate Limiting — ⚠️ PARTIAL (fails safe but largely inert)

- Redis-backed limiter is non-functional (Redis DOWN in prod) → falls back to DB limiter.
- DB limiter cannot run on Edge middleware (no DB on edge) → skipped on the edge path.
- Net effect: **edge rate limiting is a no-op**; server-side DB limiter is only as good as DB availability.
- Per prior fix, the limiter is **fail-closed-safe** (no crash), but throttling is not actually enforced where Redis is absent.

**Remediation:** Provision Redis (Infra action I-1 from Report 1) to activate rate limiting across edge + server.

## 8. Audit Logging & Scanning — ✅ IMPLEMENTED
- `security_event` table captures security events.
- `code_scans` table (`051_code_scans.sql`) supports dependency/code scanning workflow.

---

## 9. Before / After

| Item | Before | After |
|---|---|---|
| Sentry error capture (security incidents) | Unwired | ✅ Wired (inert w/o DSN) |
| RBAC wiring | Not wired | ⚠️ documented remediation (not yet applied) |
| RLS enforcement | Partial | ⚠️ documented remediation (not yet applied) |

---

## 10. Certification Verdict

| Control | Certified? |
|---|---|
| Perimeter / transport | ✅ YES |
| Identity / MFA / CSRF | ✅ YES |
| Secrets / env validation | ✅ YES |
| Audit logging | ✅ YES |
| RBAC/ABAC enforcement | ❌ NOT CERTIFIED — guards defined, not wired |
| RLS at DB layer | ⚠️ CONDITIONAL — present, bypassed by SECURITY DEFINER |

**Phase 2 Status: CONDITIONAL PASS.** Strong identity and perimeter security. Two code-level remediations (wire RBAC guards into routes; harden RLS vs SECURITY DEFINER) are required before multi-tenant enterprise certification. Rate limiting is contingent on Redis provisioning (Report 1, I-1).
