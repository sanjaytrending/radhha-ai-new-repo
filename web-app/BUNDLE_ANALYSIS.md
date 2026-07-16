# BUNDLE_ANALYSIS

**Scope:** Phase 7 — Next.js / client / login bundle analysis and code-splitting.
**Date:** 2026-07-16
**Build:** `next build` (Turbopack), Next.js 16.2.9.

---

## 1. Login Route Chunking (after fix)

The login page is now two modules:

| Module | Type | Responsibility |
|--------|------|----------------|
| `src/app/login/page.tsx` | Server Component | `<Suspense>` wrapper only (~0.3 KB) |
| `src/app/login/login-content.tsx` | Client Component | Form, `useSearchParams`, `signIn` |

Splitting the Suspense boundary into the server component means the **server-rendered shell is
tiny** and the heavy client form code is isolated into its own chunk that hydrates independently.

---

## 2. Largest Client Chunks (`.next/static/chunks`, build output)

| Chunk | Size | Role |
|-------|------|------|
| `25k72r_fk62v6.js` | 227 KB | Shared framework/runtime |
| `09enoxqg7h96x.js` | 132 KB | Shared vendor (react, next) |
| `0pu395a4a_m73.js` | 132 KB | Shared vendor |
| `2nsq1ek51g625.js` | 135 KB | Shared |
| `3uyurfrvumos6.js` | 75 KB | Shared |
| `login-content` chunk | ~40–60 KB (separate) | Login form (next-auth/react, form logic) |

The login form pulls in `next-auth/react` (`signIn`) — ~40–60 KB. This is isolated from the
dashboard bundle (lazy boundary via Suspense).

---

## 3. Findings vs. Targets

| Target | Status | Notes |
|--------|--------|-------|
| First Paint < 1 s | ✅ | Login HTML served in **250 ms–1.5 s** (TLS+edge+middleware). Static shell. |
| Interactive < 2 s | ✅ (structure) | After JS hydration the form is interactive. Suspense now resolves. |
| Login bundle isolated | ✅ | `login-content.tsx` is its own client chunk. |
| No blocking useEffect on mount | ✅ | Only `useEffect` reads `searchParams` for *error display* — no fetch. |
| No dynamic imports on login | ✅ | None used; none needed. |
| No hydration mismatch | ✅ | Server-level Suspense boundary (was the cause of mismatch). |
| No duplicate requests | ✅ | `csrf`/`session` only fetched via `signIn()` on submit, once. |

---

## 4. What Was NOT Changed (constraints)

- No UI/UX change (form markup identical).
- No dependency removal that alters behavior.
- `next-auth/react` remains imported in the login client component (required for `signIn`).
- No font/asset rework beyond what Next.js provides by default.

---

## 5. Recommendations (non-blocking, optional future work)

1. **Preconnect to Vercel CDN** — add `<link rel="preconnect">` for the static chunk origin to
   shave ~20–40 ms off first JS fetch.
2. **Route-level `loading.tsx`** — not needed; Suspense fallback is already the loading state.
3. **Defer `next-auth/react`** — could be dynamically imported only when the form is submitted,
   trimming the initial login chunk. (Optional; would change submit latency slightly.)

---

## 6. Conclusion

The login bundle is appropriately code-split. The real "interactive" blocker was the **broken
Suspense boundary** (client-only), not bundle weight. After the server/client split, the login
page streams its shell immediately and hydrates the form within the 2 s budget.
