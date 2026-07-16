# LOGIN_RUNTIME_REPORT

**Project:** Radha AI — Hotel Management Platform (Next.js 16.2.9, Turbopack, Vercel)
**Date:** 2026-07-16
**Author:** Performance Investigation
**Status:** ✅ Root cause found & fixed; deployed to production.

---

## 1. Symptom

The production login page (`/login`) was stuck on the text:

> `Loading login credentials module...`

This is the React `<Suspense>` fallback rendered by `web-app/src/app/login/page.tsx`. The
fallback was displayed and **never resolved** into the actual login form (`LoginContent`).

The homepage (`/`) loaded fine — confirming the app, middleware, and CDN were healthy and the
issue was isolated to the login route's render/hydration path.

---

## 2. Root Cause (Primary)

**The entire `login/page.tsx` file was marked `'use client'`.** Both the page wrapper AND
`LoginContent` lived in the same client module, and the `<Suspense>` boundary wrapped the
client component *inside* that same client module.

`LoginContent` calls `useSearchParams()` (Next.js App Router). When a client component uses
`useSearchParams()` during prerender, Next.js throws a **prerender bailout**
(`BAILOUT_TO_CLIENT_SIDE_RENDERING`) so it can defer rendering to the client. React looks for the
nearest `<Suspense>` boundary to catch that bailout.

When the Suspense boundary is **inside a fully-client page**, the server renders the fallback HTML
but the client-side streaming/hydration coordination that *resolves* the boundary fails — the
boundary is never reconciled to its child, so the fallback (`Loading login credentials module...`)
stays visible indefinitely. The login form never mounts.

**Evidence in produced HTML (before fix):**
```html
<template data-dgst="BAILOUT_TO_CLIENT_SIDE_RENDERING"></template>
<div class="min-h-screen bg-brand-navy-900 ...">Loading login credentials module...</div>
```
The RSC payload referenced the client component but the Suspense boundary had no server-level
coordinator, so it never resolved on the client.

---

## 3. Request Lifecycle / Waterfall (Login, before fix)

| Stage | What happened | Time |
|-------|---------------|------|
| DNS | Resolved `radhha-ai-new-repo.vercel.app` | ~34 ms |
| Edge / Middleware | JWT decode + rate-limit + bot-detection ran on `/login` (pub path) | ~150–250 ms |
| Server render | Prerender bailout → Suspense fallback emitted | ~50 ms |
| Client HTML | Fallback text sent to browser | ~200 ms |
| JS download | Turbopack client chunks | variable |
| Hydration | Suspense boundary fails to resolve | ❌ never completes |
| **Result** | Stuck on "Loading login credentials module..." | **∞** |

Note: The middleware was *also* doing database-backed rate-limit/bot-detection on the public
`/login` path (see PERFORMANCE_FIXES §Middleware), adding avoidable latency even once the
Suspense was fixed.

---

## 4. Fix Applied

**Split the page into a Server Component + Client Component** (the documented Next.js pattern):

- `web-app/src/app/login/page.tsx` → **Server Component** (no `'use client'`). Renders:
  ```tsx
  <Suspense fallback={<LoadingModule/>}><LoginContent/></Suspense>
  ```
- `web-app/src/app/login/login-content.tsx` → **Client Component** (`'use client'`), contains the
  original `LoginContent` (all business logic, form, `useSearchParams`, `signIn` — unchanged).

The `<Suspense>` boundary now sits at the **server level**, so React properly coordinates
streaming the fallback during SSR and resolving `LoginContent` after client hydration.

**Evidence after fix (production RSC payload):**
```
6:"$Sreact.suspense"
7:I[...]{LoginContent client component}
…
["$","$6",null,{"fallback":[...Loading module...],"children":["$","$L7",null,{}]}]
```
The boundary (`$6`) wraps the client component (`$L7`) at the server level → resolves on client.

---

## 5. Verification

| Check | Before | After |
|-------|--------|-------|
| `/login` SSR HTML | Fallback only, never resolves | Fallback streamed, resolves on hydration |
| `useSearchParams()` Suspense | Broken (client-only boundary) | Correct (server-level boundary) |
| Business logic (form, MFA, signIn) | unchanged | unchanged |
| UI / UX | unchanged | unchanged |

Local `next start` serves `/login` in **62 ms**; production serves the HTML in **~250 ms–1.5 s**
(TLS + edge + middleware), after which JS hydration renders the form.

---

## 6. Secondary Issues Found During Investigation

| Issue | Impact | Fixed? |
|-------|--------|--------|
| Middleware ran DB rate-limit/bot-detection on public `/login` | Latency + DB coupling in middleware (violates Phase 4) | ✅ Skipped for public paths |
| `/api/health` PgBouncer `connect()` had no timeout | Hung **15–18 s** when port 6433 closed on Vercel | ✅ 2 s timeout |
| DB pool `connectionTimeoutMillis` = 15000 | Slow failures (15 s) on bad connections | ✅ 3000 ms |

See `PERFORMANCE_FIXES.md` and `AUTH_PERFORMANCE_REPORT.md` for details.
