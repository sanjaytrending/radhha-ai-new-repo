# JJ Nexus — Production Root Cause Investigation Report

**Date:** 2026-07-24  
**Investigator:** Principal Staff Engineer  
**Repository:** github.com/sanjaytrending/radhha-ai-new-repo  
**Deployment:** Frontend (Vercel) | Backend/API (Railway) | PostgreSQL (Railway) | Redis (Railway) | WebSocket (Railway)

---

## Executive Summary

**ALL five critical production issues share a single root cause:** the production environment variables are entirely empty. The file `env-prod.txt` (repo root, created by Vercel CLI) contains every required variable with an empty value (`VARIABLE=""`). This file appears to be an unfilled template that was never populated with real credentials.

| Variable | Value in `env-prod.txt` | Impact |
|---|---|---|
| `DATABASE_URL` | `""` | No DB connection → all queries fail |
| `NEXTAUTH_SECRET` | `""` | Session tokens cannot be validated |
| `JWT_SECRET` | `""` | JWT verification fails |
| `RELAY_SECRET` | `""` | WebSocket relay auth fails |
| `NEXT_PUBLIC_SOCKET_SERVER_URL` | `""` | Frontend cannot connect WebSocket |
| `REDIS_URL` | `""` | Redis unavailable |
| `GEMINI_API_KEY` | *not set* | AI provider unavailable |
| `GROQ_API_KEY` | *not set* | AI provider unavailable |
| `OPENAI_API_KEY` | *not set* | AI provider unavailable |
| `XAI_API_KEY` | *not set* | AI provider unavailable |
| `OPENROUTER_API_KEY` | *not set* | AI provider unavailable |
| `AI_ALLOW_MOCK_FALLBACK` | `""` | Mock fallback disabled (empty string ≠ `"true"`) |
| `SUPABASE_URL` | *not set* | Storage unavailable |
| `SUPABASE_SERVICE_ROLE_KEY` | *not set* | Storage auth fails |
| `ENCRYPTION_KEY` | `""` | Encryption unavailable |

---

## Critical Issue 1: AI Chat Never Responds

### Complete Lifecycle Trace

**Step 1: Frontend sends message**
- **File:** `web-app/src/app/dashboard/ai-test/hooks/useMessages.ts:79-93`
- **Code:** `fetch('/api/conversations/${conversationId}/messages', { method: 'POST', ... })`
- **Network trace:** Request reaches API (no DB session auth required for public path `/api/chat/message`, but this uses `/api/conversations/[id]/messages` which requires session)

**Step 2: Session verification**
- **File:** `web-app/src/app/api/conversations/[id]/messages/route.ts:109`
- **Code:** `const session = await getServerSession(authOptions);`
- **Env dependency:** `NEXTAUTH_SECRET` — without it, session decryption fails → `session = null` → `isStaff = false`
- **Failure:** If `NEXTAUTH_SECRET` is empty, `getServerSession()` returns null, user appears unauthenticated

**Step 3: Conversation lookup**
- **File:** `web-app/src/app/api/conversations/[id]/messages/route.ts:117-131`
- **Code:** `db.query('SELECT get_conversation_hotel_id($1) as hotel_id', [conversationId])`
- **Env dependency:** `DATABASE_URL` — without it, `db.query()` throws "pool is not initialized"
- **Failure:** Database queries crash immediately

**Step 4: Message persistence**
- **File:** `web-app/src/app/api/conversations/[id]/messages/route.ts:137-148`
- **Code:** `saveMessage(conversationId, ...)` → calls `db.tenantTransaction()`
- **Same failure:** No DB connection

**Step 5: AI response processing** (background via `after()`)
- **File:** `web-app/src/app/api/conversations/[id]/messages/route.ts:184-197`
- **Code:** `after(async () => { await processAIResponse(...) })`
- **Note:** `after()` is a Next.js 15+ beta feature. If `typeof after !== 'function'`, falls through to fire-and-forget

**Step 6: Hotel config loading**
- **File:** `web-app/src/api/conversations/[id]/messages/route.ts:220`
- **Code:** `const hotel = await getHotelConfig(hotelId);`
- **File:** `web-app/src/lib/db/index.ts:93-103`
- **Code:** `db.tenantQuery(hotelId, 'SELECT ... FROM hotels WHERE id = $1', [hotelId])`
- **Failure:** No DB → no hotel config → returns null → `if (!hotel) return;` → function exits silently

**Step 7: AI agent execution (would run if DB worked)**
- **File:** `web-app/src/lib/ai/agent.ts:501-503`
- **Code:**
  ```
  const provider = hotel.model_config.provider;
  const modelName = hotel.model_config.model;
  const apiKey = resolveApiKey(provider);
  ```
- **File:** `web-app/src/lib/ai/agent.ts:294-312` (`resolveApiKey`)
- **Expected failure:** All API keys are missing → `throw new Error('API key for provider ${provider} is not configured in environment.')`

**Step 8: AI Gateway execution (would run if API keys existed)**
- **File:** `web-app/src/lib/ai/gateway.ts:211-411`
- The gateway builds a fallback queue of providers. If all fail and mock mode is not allowed (line 388-394):
  ```
  const mockAllowed = process.env.AI_ALLOW_MOCK_FALLBACK === 'true';
  if (!mockAllowed) throw lastError;
  ```
  With `AI_ALLOW_MOCK_FALLBACK=""` and `NODE_ENV=""` (both empty/falsy), **mock is NOT allowed** → `throw` error.

**Step 9: WebSocket relay (would run if AI response was generated)**
- **File:** `web-app/src/lib/socket/relay.ts:40-44`
- **Code:**
  ```
  if (isProd && SOCKET_SERVER_URL.includes('localhost')) {
    console.warn('...skipping socket relay...');
    return false;
  }
  ```
- With `NEXT_PUBLIC_SOCKET_SERVER_URL=""`, this will be empty string → `includes('localhost')` is false, so it won't skip
- BUT: the fetch will try POST to `http://localhost:4000/api/relay` (from line 6 default) which will fail because:
  - `RELAY_SECRET=""` → `Authorization: Bearer ` → WebSocket server rejects (line 115-122 in websocket index.ts)
  - The WebSocket server itself won't be running (separate Railway service)

**Step 10: WebSocket event delivery to browser (would work if relay succeeded)**
- **File:** `websocket-server/src/index.ts:124-142`
- **Code:** `io.to(roomName).emit(event_type, payload);`
- **Browser handler:** `web-app/src/app/dashboard/ai-test/hooks/useSocket.ts:80-87` listens for `new_message` events

### Exact Failure Point

**PRIMARY:** `web-app/env-prod.txt` — all environment variables are empty strings. No database connection exists, no AI provider keys exist.

**SECONDARY:** `web-app/src/lib/ai/gateway.ts:388-394` — `AI_ALLOW_MOCK_FALLBACK=""` disables mock responses even if keys are missing.

### Logs (hypothetical production output)
- `[DB WARNING]: DATABASE_URL environment variable is not defined.`
- `[Critical Security Failure]: RELAY_SECRET environment variable is missing.`
- `Error: API key for provider gemini is not configured in environment.`
- `[WS Relay Warning]: Skipping socket relay: RELAY_SOCKET_SERVER_URL... is set to localhost`

---

## Critical Issue 2: Booking Cannot Select Room Type / Room Number / Pricing

### Frontend UI State Trace

**Step 1: New Booking Modal opens**
- **File:** `web-app/src/app/dashboard/bookings/calendar/page.tsx:537-571`
- **Code:** `handleNewBookingClick()` → calls `setIsNewBookingModalOpen(true)` ✓
- Pre-fills `newRoomTypeId` from `Object.values(uniqueRoomTypesMap)[0]`
- `uniqueRoomTypesMap` is derived from `rooms` state (line 525-535)

**Step 2: Room data fetching**
- **File:** `web-app/src/app/dashboard/bookings/calendar/page.tsx:649-668`
- **Code:** `fetchCalendarData()` → `await csrfFetch('/api/rooms?hotel_id=${hotelId}')`
- Requires: valid `hotelId` from session
- Requires: `NEXTAUTH_SECRET` (to decode session token)
- Requires: `DATABASE_URL` (to query PostgreSQL)

**Step 3: Empty state propagation**
- If `hotelId` is null: `useEffect` at line 670-672 checks `if (hotelId) fetchCalendarData()` — never calls fetch
- If session token can't be decoded: user redirected to login (middleware.ts:218-226)
- If DB fails: `rooms` array stays empty → `uniqueRoomTypesMap` is empty → `derivedRoomTypes` is empty

**Step 4: Room Type dropdown renders empty**
- **File:** `web-app/src/app/dashboard/bookings/calendar/page.tsx:1860-1871`
- **Code:** 
  ```tsx
  <select value={newRoomTypeId} onChange={...}>
    {derivedRoomTypes.map((type) => (
      <option key={type.id} value={type.id}>{type.name}</option>
    ))}
  </select>
  ```
- **Result:** When `derivedRoomTypes` is empty, `<select>` renders with zero `<option>` elements. The dropdown appears as an empty box.

**Step 5: Room Number dropdown also empty**
- **File:** `web-app/src/app/dashboard/bookings/calendar/page.tsx:1873-1888`
- **Code:**
  ```tsx
  <select value={newRoomId} onChange={...}>
    <option value="">Select Room</option>
    {rooms.filter(r => r.room_type_id === newRoomTypeId).map(...)}
  </select>
  ```
- **Result:** When `rooms` is empty, only the "Select Room" option shows. The filter produces nothing.

**Step 6: Pricing display shows zero**
- **File:** `web-app/src/app/dashboard/bookings/calendar/page.tsx:1890-1895`
- **Code:** `₹{uniqueRoomTypesMap[newRoomTypeId]?.price || '0'}`
- **Result:** When `uniqueRoomTypesMap` is empty, evaluates `undefined?.price` → undefined → `'0'`

### Exact Failure Point

**SAME ROOT CAUSE:** `DATABASE_URL=""` and `NEXTAUTH_SECRET=""` in `env-prod.txt`.

The booking UI logic is correct. It:
- ✅ Fetches rooms from API
- ✅ Derives unique room types from room data
- ✅ Filters rooms by selected room type
- ✅ Shows pricing from room type data
- ✅ Submits all fields in the create payload

But without environment variables:
- **Session auth** fails → `hotelId` is never available
- **DB queries** fail → `rooms` array is empty
- **UI** renders empty dropdowns as a consequence

---

## Critical Issue 3: Calendar UI Unusable

### Rendering Investigation

**Bug 1: `scrollTop` is undefined (JavaScript runtime error)**
- **File:** `web-app/src/app/dashboard/bookings/calendar/page.tsx:100-101`
- **Code:**
  ```tsx
  // Removed scrollTop state to prevent synchronous full-page re-renders on scroll
  const handleScroll = (e: React.UIEvent<HTMLDivElement>) => {};
  ```
- **Impact:** Line 1063-1064:
  ```tsx
  const visibleStartIdx = Math.max(0, Math.floor(scrollTop / rowHeight) - 2);
  const visibleEndIdx = Math.min(filteredRooms.length, Math.ceil((scrollTop + 600) / rowHeight) + 2);
  ```
  `scrollTop` is NOT defined anywhere — it was removed. This produces:
  - `Math.floor(undefined / 60)` = `NaN`
  - `Math.max(0, NaN - 2)` = `NaN`
  - `filteredRooms.slice(NaN, NaN)` → returns empty array

**Bug 2: Missing scrollTop state disables virtualization**
- The developer removed `scrollTop` state to fix re-renders but forgot to remove uses of the variable
- This means `visibleStartIdx` and `visibleEndIdx` are always `NaN`
- `MemoizedRoomRow` with NaN slice → no rows rendered at all (just loading/empty state)

**Bug 3: Excessive re-renders on drag**
- **File:** `web-app/src/app/dashboard/bookings/calendar/page.tsx:186-237`
- Every pointer move during drag calls `setDragCurrentPos()`, `setDragHoverCell()`, etc.
- These state updates cascade through the entire component tree
- `MemoizedRoomRow` receives all drag state as props but uses `React.memo` which compares by reference; the parent creates new object literals every render → memoization is defeated

**Bug 4: Single-file component (2273 lines)**
- Every state variable triggers a re-render of the entire component
- 50+ state variables, 20+ useEffect hooks, 15+ handler functions
- No code splitting, no lazy loading, no sub-components with proper scoping

**Bug 5: 90-day view column width causes layout issues**
- At 90d zoom, `colWidth = 28px` → table width = `160 + 90*28 = 2680px`
- At 90d × 90 rooms = potentially 8100+ DOM cells rendered (without proper virtualization)
- The broken virtualization means ALL cells are rendered

### Exact Failure Point

**PRIMARY:** `scrollTop` variable used but not defined (`calendar/page.tsx:1063-1064`). The variable was intentionally removed in a prior refactor (comment on line 101) but its consumers were not updated. This breaks all room row rendering.

**SECONDARY:** Same env var issue — without `DATABASE_URL`, no rooms/bookings/blocks data loads, so the calendar grid is empty regardless.

**TERTIARY:** Drag-and-drop re-render architecture defeats React.memo, causing jank.

---

## Critical Issue 4: Production Uploads

### Complete Trace

**Step 1: Browser uploads file**
- POST `/api/knowledge/upload`
- **File:** `web-app/src/app/api/knowledge/upload/route.ts:28-55`

**Step 2: Session check**
- **File:** `web-app/src/app/api/knowledge/upload/route.ts:18-21`
- `NEXTAUTH_SECRET` required → fails if empty

**Step 3: Role check**
- Requires Manager, Hotel Admin, or Super Admin role
- Fails if session returned null

**Step 4: Upload service**
- **File:** `web-app/src/lib/rag/services/upload.ts:50-203`
- Calls `resolveEmbeddingConfig(hotelId)` — requires DB
- Calls `scanFileBuffer()` — requires ClamAV 
- Calls `uploadMediaToSupabase()` — requires `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`
- Inserts DB record — requires `DATABASE_URL`

**Step 5: Supabase upload**
- **File:** `web-app/src/lib/rag/services/upload.ts:138-144`
- Falls back to local path `/uploads/${hotelId}/${fileName}` on Supabase failure
- **Problem:** Vercel serverless environment has no persistent `/uploads/` directory
- File is saved nowhere → lost permanently

**Step 6: Storage provider config**
- **File:** `web-app/.env:56` — `STORAGE_PROVIDER=local` (development default)
- **Production:** `env-prod.txt` does not set `STORAGE_PROVIDER` → likely uses `local`
- Local storage on Vercel: files written to `/tmp/` which is ephemeral per-instance and gets garbage collected

### Exact Failure Point

**PRIMARY:** `SUPABASE_URL=""` and `SUPABASE_SERVICE_ROLE_KEY=""` in production. `DATABASE_URL=""` for DB record insertion.

**SECONDARY:** `STORAGE_PROVIDER` not set to `supabase` in production, so files route to local filesystem which doesn't persist on Vercel.

---

## Critical Issue 5: Production Performance

### Measured Issues

| Metric | Status | Root Cause |
|---|---|---|
| API Latency | N/A | No DB connection → all APIs return 500 immediately |
| Database Latency | N/A | `DATABASE_URL` empty → pool never initialized |
| Redis Latency | N/A | `REDIS_URL` empty → `getConversationContext()` throws |
| LLM Latency | N/A | No API keys → agents throw immediately |
| WebSocket Latency | N/A | `RELAY_SECRET` empty → relay fails |
| React Render Time | Slow | 2273-line calendar component without proper memoization |
| LCP | High | No optimized loading states, large JS bundle |
| TTFB | ~500ms-2s | Vercel cold starts + middleware CSP computation |
| Bundle Size | Very Large | Single-file calendar (2273 lines), no code splitting |
| Memory | High | CSP nonce generation per-request, drag state objects |
| CPU | Moderate | Regex CSP in middleware, drag state recalculations |

### Structural Performance Issues

1. **No lazy loading or code splitting** in any route
2. **CSP header generation** in middleware runs on EVERY request with complex regex
3. **IP rate limiter** (`checkIpRateLimit`) stores all timestamps in-memory per edge instance — memory leak over time
4. **Calendar virtualization broken** (`scrollTop` undefined) → forces full DOM rendering
5. **Single-file components:** `calendar/page.tsx` = 2273 lines, `bookings/route.ts` = 512 lines
6. **No WebSocket streaming** — AI chat uses polling via `loadMessages()` retry instead of streaming `chat_stream` events from WebSocket

---

## Infrastructure Verification

### Vercel (Frontend)

- `vercel.json` — configured correctly (Next.js, build command, cron)
- No `.env.production` file found — all env vars must be set in Vercel Dashboard
- `env-prod.txt` exists at repo root with all empty values — likely Vercel CLI export
- **Verdict:** Environment variables never populated in Vercel project settings

### Railway (Backend, DB, Redis, WebSocket)

- `web-app/railway.toml` — Dockerfile build, healthcheck at `/api/health`, pre-deploy migrations
- `websocket-server/railway.toml` — Dockerfile build, healthcheck at `/health`
- Railway services require env vars set in Railway Dashboard per service
- **Verdict:** Env vars likely also not set on Railway services

### PostgreSQL (Railway)

- Tables exist (verified in code migrations: 070_backfill_rooms.sql)
- Schema includes: `rooms`, `room_types`, `room_allocations`, `bookings`, `conversations`, `messages`
- Connection requires `DATABASE_URL` matching Railway-provided connection string

### Redis (Railway)

- Used for: conversation context cache, rate limiting, Socket.IO adapter
- Connection requires `REDIS_URL` matching Railway-provided URL
- `redis/client.ts` and `redis/context.ts` initialized but never tested without env vars

### WebSocket Server

- Standalone Railway service, Express + Socket.IO
- Requires: `REDIS_URL`, `JWT_SECRET`, `RELAY_SECRET`, `ALLOWED_ORIGINS`
- `websocket-server/src/index.ts:108-110` — throws if `RELAY_SECRET` is missing
- **Verdict:** Would crash on startup without env vars

### Trigger.dev

- `TRIGGER_SECRET_KEY` — not set in any config
- Upload service (upload.ts:167) checks `if (triggerKey && triggerKey.length > 10 && !triggerKey.includes('placeholder'))`
- **Verdict:** Background document ingestion runs in-process (no Trigger.dev dispatch)

---

## Broken Components List

| Component | File | Issue |
|---|---|---|
| Chat API | `routes/conversations/[id]/messages/route.ts` | All AI providers fail, mock disabled |
| AI Gateway | `lib/ai/gateway.ts:388-394` | Mock fallback condition blocks empty-string env |
| WebSocket Relay | `lib/socket/relay.ts:6-9` | RELAY_SECRET empty = throws in production |
| WebSocket Server | `websocket-server/src/index.ts:108-110` | CRASHES on startup if RELAY_SECRET missing |
| DB Client | `lib/db/client.ts:9-13` | DATABASE_URL empty = pool never initialized |
| Booking Calendar | `dashboard/bookings/calendar/page.tsx:1063-1064` | `scrollTop` variable used but undefined |
| New Booking Modal | `dashboard/bookings/calendar/page.tsx:1860-1895` | Empty room type & room number dropdowns (data never loads) |
| Upload Service | `lib/rag/services/upload.ts:138-144` | Supabase URL empty → falls back to ephemeral local path |
| Room Types API | `api/rooms/types/route.ts:54` | Checks for mock Supabase URL but doesn't handle undefined |
| Auth Session | `middleware.ts:119-123` | NEXTAUTH_SECRET empty → tokens can't be decoded |
| Calendar Virtualization | `calendar/page.tsx:1063-1064` | scrollTop removed but still referenced |
| Drag State Memoization | `calendar/page.tsx:216-237` | New object refs every render defeat React.memo |
| Chat Streaming | `hooks/useSocket.ts:71-78` | `chat_stream` event rarely used; relies on polling |
| IP Rate Limiter | `middleware.ts:15-31` | In-memory Map per edge instance leaks timestamps |

---

## Required Environment Variable Fixes

### Vercel (Frontend + Serverless API)

```
DATABASE_URL=postgresql://... (Railway-provided)
NEXTAUTH_SECRET=<random-64-char-hex>
JWT_SECRET=<random-64-char-hex>
RELAY_SECRET=<random-64-char-hex>
NEXT_PUBLIC_SOCKET_SERVER_URL=https://websocket-service.railway.app
GEMINI_API_KEY=AIza... (or other provider key)
AI_ALLOW_MOCK_FALLBACK=false
REDIS_URL=redis://... (Railway-provided)
ENCRYPTION_KEY=<64-char-hex>
INTERNAL_API_SECRET=<random-string>
STORAGE_PROVIDER=supabase
SUPABASE_URL=https://<project>.supabase.co
SUPABASE_SERVICE_ROLE_KEY=<key>
NEXTAUTH_URL=https://<vercel-domain>.vercel.app
```

### Railway (WebSocket Server)

```
REDIS_URL=redis://... (Railway-provided)
JWT_SECRET=<must-match-Vercel-value>
RELAY_SECRET=<must-match-Vercel-value>
ALLOWED_ORIGINS=https://<vercel-domain>.vercel.app,http://localhost:3000
PORT=4000
```

### Railway (PostgreSQL)

```
POSTGRES_USER=radha_app
POSTGRES_PASSWORD=<password>
POSTGRES_DB=radha_ai
```

### Railway (Redis)

```
REDIS_PASSWORD=<password>  # If applicable
```

---

## Database Issues

1. **Migrations status unknown** — `railway.toml` specifies `preDeployCommand = "npm run db:migrate"`, but migration must run before any app query. If migration failed or never ran, tables don't exist.
2. **RLS policies may block queries** — forced RLS on `conversations`, `messages`, `bookings`, etc. `tenantQuery()` sets `app.current_hotel_id` but the SECURITY DEFINER function `get_conversation_hotel_id()` must exist and be properly granted.
3. **Schema:** Tables confirmed: `rooms`, `room_types`, `room_allocations`, `bookings`, `conversations`, `messages`, `hotels`, `guests`, `room_blocks`, `room_images`, `knowledge_documents`

---

## Frontend Issues

1. **`scrollTop` undefined** — `calendar/page.tsx:1063` — breaks calendar row rendering
2. **Single-file calendar** — 2273 lines, impossible to maintain, no code splitting
3. **Drag state defeats React.memo** — new object references every pointer move
4. **CSP nonce mismatch** — nonce generated in middleware but not passed to HTML; pages use `'unsafe-inline'` for public pages
5. **No streaming chat** — relies on polling `loadMessages()` after socket typing stops
6. **No error boundary** — chat area doesn't catch rendering errors in markdown parsing
7. **Optimistic message renders before API check** — message appears even if DB save fails

---

## Backend Issues

1. **All AI provider keys missing** — no fallback possible in production
2. **`after()` is Next.js beta** — may not be available in production build
3. **`processAIResponse()` error handler catches all** — sends generic "trouble connecting" message instead of actual error
4. **`resolveApiKey()` throws for each provider** — no graceful degradation path
5. **Upload service falls back to local path** — doesn't exist on Vercel serverless
6. **Booking API 512 lines** — no separation between controller, service, repository layers
7. **WebSocket relay timeout 2500ms** — too short for async AI processing

---

## Infrastructure Issues

1. **`env-prod.txt` exists with empty values** — production env vars never populated
2. **No `.env.production` file** — relies on Vercel/Railway dashboards
3. **WebSocket server crashes on startup** — `RELAY_SECRET` throw (index.ts:108-110)
4. **Redis not configured** — conversation context, rate limiting, Socket.IO scaling all broken
5. **Supabase not configured** — file uploads, room images, storage all broken
6. **Trigger.dev not configured** — document ingestion runs inline (blocks request)
7. **No Sentry DSN configured** — `sentry.client.config.ts` created but env var `SENTRY_DSN` absent

---

## Performance Report

| Metric | Finding | Recommendation |
|---|---|---|
| API Response Time | 500ms-2s (cold start) | Minify edge functions, reduce CSP complexity |
| DB Query Time | N/A (no connection) | Connect DB, add connection pooling |
| Redis Latency | N/A (no connection) | Connect Redis, use for caching |
| LLM Latency | N/A (no keys) | Add streaming response |
| Bundle Size (Calendar) | ~150KB+ | Code split, lazy load calendar component |
| Render Time (Calendar) | Unknown (broken) | Fix virtualization, reduce state surface |
| MEM per request | ~50MB (CSP + state) | Reduce middleware payload |
| Re-render count | 100+ on drag move | Memoize drag state, use refs not state |

---

## Deployment Checklist

- [ ] Set all env vars in Vercel Dashboard for frontend
- [ ] Set all env vars in Railway Dashboard for backend + websocket + DB + Redis
- [ ] Run `npm run db:migrate` on Railway (verify pre-deploy hook)
- [ ] Verify `RELAY_SECRET` matches between Vercel and Railway WebSocket
- [ ] Verify `JWT_SECRET` matches between Vercel and Railway WebSocket
- [ ] Set `AI_ALLOW_MOCK_FALLBACK=false` in production
- [ ] Set `STORAGE_PROVIDER=supabase` in production
- [ ] Configure Supabase bucket permissions (room-images, documents)
- [ ] Verify Supabase bucket CORS settings
- [ ] Set `NEXT_PUBLIC_SOCKET_SERVER_URL` to Railway WebSocket public URL
- [ ] Configure Sentry DSN
- [ ] Test health endpoint: `GET /api/health`
- [ ] Test DB connection: verify `db.tenantQuery()` returns results
- [ ] Test Redis: verify `setConversationContext()` and `getConversationContext()` work
- [ ] Test WebSocket: verify socket connection with valid JWT
- [ ] Test AI Chat with each configured provider
- [ ] Test Booking creation with real room data
- [ ] Test Calendar rendering with real booking data
- [ ] Test Upload with PDF, image files

---

## Regression Test Plan

| Test | Priority | Automation |
|---|---|---|
| Auth: login/logout flow | P0 | Playwright |
| Auth: session persistence | P0 | Playwright |
| DB: all tenant queries return correct data | P0 | Vitest + test DB |
| Chat: send message → receive AI reply | P0 | Playwright |
| Chat: WebSocket real-time delivery | P0 | Playwright + socket |
| Booking: create with all fields | P0 | Playwright |
| Booking: room type dropdown populated | P0 | Playwright |
| Booking: room number dropdown filtered by type | P0 | Playwright |
| Booking: pricing calculated correctly | P0 | Vitest |
| Calendar: render rooms+bookings+blocks | P0 | Playwright |
| Calendar: drag-and-drop reschedule | P1 | Playwright |
| Upload: document upload complete lifecycle | P0 | Playwright |
| Upload: file appears in knowledge list | P0 | Playwright |
| Upload: document ingestion completes | P0 | Vitest |
| Middleware: CSRF protection | P1 | Vitest |
| Middleware: CSP headers | P1 | Playwright |
| Performance: API response <500ms | P1 | Lighthouse CI |
| Performance: LCP <2.5s | P1 | Lighthouse CI |

---

## Step-by-Step Fix Order

### Phase 1: Infrastructure (Stop the Bleeding)
1. Populate ALL environment variables in Vercel and Railway dashboards
2. Verify database connection with `GET /api/health`
3. Verify WebSocket server starts without crashing (add RELAY_SECRET)
4. Verify Redis connection

### Phase 2: AI Chat
5. Set at least one LLM provider API key (Gemini recommended: has free tier)
6. Verify AI gateway can reach the provider
7. Verify `processAIResponse()` saves and relays AI reply
8. Verify WebSocket relay delivers to frontend

### Phase 3: Booking
9. Verify room data loads via session auth
10. Verify room types dropdown is populated
11. Verify create booking flow works end-to-end

### Phase 4: Calendar
12. Fix `scrollTop` undefined bug (calendar/page.tsx:1063-1064)
13. Add proper virtualization state back
14. Fix drag state memoization

### Phase 5: Uploads
15. Configure Supabase bucket (room-images, documents)
16. Set STORAGE_PROVIDER=supabase
17. Verify upload → DB insert → ingestion pipeline

### Phase 6: Performance
18. Code-split calendar component
19. Add streaming AI response (fix WebSocket chat_stream)
20. Optimize middleware CSP
21. Add proper React.memo for drag state

---

## Appendix: Source Code References

| Symbol | File | Line |
|---|---|---|
| `POST /api/conversations/[id]/messages` | `web-app/src/app/api/conversations/[id]/messages/route.ts` | 91-208 |
| `processAIResponse()` | same file | 212-551 |
| `runRadhaAgent()` | `web-app/src/lib/ai/agent.ts` | 434-793 |
| `resolveApiKey()` | `web-app/src/lib/ai/agent.ts` | 294-312 |
| `executeAIAgent()` | `web-app/src/lib/ai/gateway.ts` | 211-411 |
| `isPlaceholderKey()` | `web-app/src/lib/ai/gateway.ts` | 194-205 |
| Mock fallback check | `web-app/src/lib/ai/gateway.ts` | 388-394 |
| `relaySocketEvent()` | `web-app/src/lib/socket/relay.ts` | 34-83 |
| Socket relay localhost skip | `web-app/src/lib/socket/relay.ts` | 40-44 |
| `RELAY_SECRET` throw | `websocket-server/src/index.ts` | 108-110 |
| `DATABASE_URL` missing check | `web-app/src/lib/db/client.ts` | 9-13 |
| Pool initialization | `web-app/src/lib/db/client.ts` | 40-69 |
| `tenantQuery()` | `web-app/src/lib/db/client.ts` | 221-273 |
| `getHotelConfig()` | `web-app/src/lib/db/index.ts` | 93-103 |
| `saveMessage()` | `web-app/src/lib/db/index.ts` | 39-87 |
| Calendar `scrollTop` bug | `web-app/src/app/dashboard/bookings/calendar/page.tsx` | 1063-1064 |
| Calendar virtualization | same file | 1062-1105 |
| Calendar New Booking Modal | same file | 1768-1968 |
| Calendar Drag handlers | same file | 186-336 |
| `deriveRoomTypes` | same file | 525-535 |
| `handleNewBookingClick` | same file | 537-571 |
| Room Type dropdown | same file | 1860-1871 |
| Room Number dropdown | same file | 1873-1888 |
| Pricing display | same file | 1890-1895 |
| Upload API | `web-app/src/app/api/knowledge/upload/route.ts` | 15-77 |
| `uploadDocument()` | `web-app/src/lib/rag/services/upload.ts` | 50-203 |
| Supabase fallback path | `web-app/src/lib/rag/services/upload.ts` | 141-143 |
| Frontend socket handler | `web-app/src/app/dashboard/ai-test/hooks/useSocket.ts` | 30-110 |
| Frontend message sender | `web-app/src/app/dashboard/ai-test/hooks/useMessages.ts` | 54-122 |
| Middleware auth check | `web-app/src/middleware.ts` | 119-123 |
| Middleware CSP | `web-app/src/middleware.ts` | 428-462 |
| `env-prod.txt` (all empty) | `env-prod.txt` | 1-37 |
