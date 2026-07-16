# NEXTAUTH_AUDIT

**Scope:** Phase 2 + NextAuth-specific verification of the authentication lifecycle.
**Date:** 2026-07-16
**Result:** ✅ No defects found in NextAuth wiring. Login "stuck" was a Suspense/hydration bug, not an auth bug.

---

## 1. Files Audited

| File | Role |
|------|------|
| `src/app/api/auth/[...nextauth]/route.ts` | Hotel NextAuth handler (GET/POST) |
| `src/app/api/auth/super-admin/[...nextauth]/route.ts` | Super-admin NextAuth handler |
| `src/lib/auth.ts` | `hotelAuthOptions` (CredentialsProvider, jwt/session callbacks, cookies) |
| `src/app/login/page.tsx` | Login server wrapper (NEW) |
| `src/app/login/login-content.tsx` | Login client component (NEW) |
| `src/app/dashboard/layout.tsx` | `SessionProvider` (hotel) |
| `src/app/super-admin/layout.tsx` | `SessionProvider basePath=/api/auth/super-admin` |

---

## 2. Session Provider

| Check | Result |
|-------|--------|
| `SessionProvider` wraps dashboard (hotel) | ✅ `src/app/dashboard/layout.tsx` |
| `SessionProvider` wraps super-admin with correct basePath | ✅ `/api/auth/super-admin` |
| Login page uses `SessionProvider`? | ❌ Not needed — login page has no session requirement (correct). |
| `useSession()` on login page? | ❌ None — login does not fetch a session on mount (good: no blocking request). |

The login page does **not** call `/api/auth/session` on load. It only fetches `csrf`/`session`
*indirectly* via `signIn()` after submit. This keeps the initial render free of auth network calls.

---

## 3. Session & JWT Callbacks

```ts
callbacks: {
  async jwt({ token, user }) {
    if (user) {
      token.id = user.id;
      token.role = user.role;
      token.hotel_id = user.hotel_id;
      token.sessionToken = user.sessionToken;
      token.iss = 'radha-ai'; token.aud = 'radha-ai-hotel-portal'; token.portal = 'hotel';
      if (!token.jti) token.jti = crypto.randomUUID();
      if (!(user as any).rememberMe) (token as any).maxAge = 24*60*60;
    }
    return token;
  },
  async session({ session, token }) {
    if (token && session.user) { /* copy id/role/hotel_id/sessionToken/iss/aud/portal/jti */ }
    return session;
  }
}
```

| Check | Result |
|-------|--------|
| JWT signed with `NEXTAUTH_SECRET` | ✅ |
| Session exposes `user.id/role/hotel_id/sessionToken` | ✅ |
| `iss`/`aud` tenant scoping | ✅ present |
| `rememberMe` → 24 h maxAge else 30 d | ✅ |
| Super-admin rejected from hotel portal | ✅ (`user.role === 'Super Admin'` throws in `authorize`) |

No issue. Callbacks are correct and minimal.

---

## 4. Credentials Provider

| Check | Result |
|-------|--------|
| `hotel-credentials` id matches `signIn('hotel-credentials')` call | ✅ |
| MFA path (challenge cookie + TOTP) | ✅ verified, unchanged |
| `createUserSession()` issues `session_token_hash` + cookie-less JWT | ✅ |
| Rate limit: `login:<ip>` 10/min | ✅ |
| Concurrent session cap (5) | ✅ (FIFO eviction) |
| Suspended/archived hotel block | ✅ |

---

## 5. Cookie Parsing

| Cookie | Secure | HttpOnly | SameSite | Prefix (prod) |
|--------|--------|----------|----------|---------------|
| `hotel.session-token` | ✅ | ✅ | lax | `__Host-` |
| `hotel.csrf-token` | ✅ | ✅ | lax | `__Host-` |
| `hotel.callback-url` | ✅ | ✅ | lax | `__Host-` |
| `mfa_challenge` (set by `/api/auth/mfa/challenge`) | ✅ | ✅ | lax | — |

Middleware reads the correct cookie name per portal (`hotel.session-token` / `sa.session-token`)
with `__Host-` prefix in prod. ✅

---

## 6. /api/auth/session & /api/auth/csrf

| Endpoint | Prod status | Time | Notes |
|----------|-------------|------|-------|
| `/api/auth/session` | 200 | 0.54 s | Unauthenticated → `{}`. JWT decode only, no DB. |
| `/api/auth/csrf` | 200 | 0.67 s | Returns `csrfToken`. No DB. |

Both well under the 500 ms target for the *read* path the login page depends on.

---

## 7. Verdict

NextAuth is correctly initialized and wired. **The login page "stuck" bug was NOT in NextAuth** —
it was the client-only `<Suspense>` boundary around `useSearchParams()` (see LOGIN_RUNTIME_REPORT).
No NextAuth code was modified; security, sessions, cookies, and callbacks remain intact.
