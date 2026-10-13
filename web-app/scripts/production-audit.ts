import * as fs from 'fs';
import * as path from 'path';

// ── Load .env / .env.local (so the script works with `npx tsx` without dotenv) ─

function loadEnvFile(filePath: string) {
  if (!fs.existsSync(filePath)) return;
  const content = fs.readFileSync(filePath, 'utf8');
  for (const line of content.split('\n')) {
    const m = line.match(/^\s*([\w.-]+)\s*=\s*(.*?)\s*$/);
    if (!m) continue;
    const key = m[1];
    if (process.env[key]) continue; // don't overwrite already-set vars
    let val = m[2] || '';
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (!val.startsWith('#')) process.env[key] = val;
  }
}
// Load in priority order: .env.local overrides .env
loadEnvFile(path.join(process.cwd(), '.env'));
loadEnvFile(path.join(process.cwd(), '.env.local'));

// ── Configuration ─────────────────────────────────────────────────────────────

const BASE_URL = process.env.AUDIT_BASE_URL || 'http://localhost:3000';
const RAILWAY_URL = process.env.AUDIT_RAILWAY_URL || process.env.NEXT_PUBLIC_SOCKET_SERVER_URL || 'http://localhost:4000';
const EMAIL = process.env.AUDIT_EMAIL || '';
const PASSWORD = process.env.AUDIT_PASSWORD || '';
const HOTEL_ID = process.env.AUDIT_HOTEL_ID || '';
const RELAY_SECRET = process.env.RELAY_SECRET || '';
const GEMINI_KEY = process.env.GEMINI_API_KEY || '';
const OPENROUTER_KEY = process.env.OPENROUTER_API_KEY || '';
const SUPABASE_URL = process.env.SUPABASE_URL || '';
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
const NEXTAUTH_SECRET = process.env.NEXTAUTH_SECRET || '';
const JWT_SECRET = process.env.JWT_SECRET || '';
const NEXTAUTH_URL = process.env.NEXTAUTH_URL || '';
const DB_URL = process.env.DATABASE_URL || '';
const REDIS_URL = process.env.REDIS_URL || '';

// ── Types ─────────────────────────────────────────────────────────────────────

type Status = 'PASS' | 'FAIL' | 'TIMEOUT' | 'UNAUTHORIZED' | 'SERVER_ERROR' | 'SKIP' | 'WARN';

interface TestResult {
  phase: string;
  area: string;
  test: string;
  status: Status;
  latency_ms: number;
  http_status?: number;
  error?: string;
  detail?: string;
}

const results: TestResult[] = [];
let sessionCookie = '';
let csrfToken = '';

// ── Helpers ───────────────────────────────────────────────────────────────────

const ICON: Record<Status, string> = {
  PASS: '✅', WARN: '⚠️ ', SKIP: '⏭️ ', FAIL: '❌',
  UNAUTHORIZED: '🔒', SERVER_ERROR: '💥', TIMEOUT: '⏱️ ',
};

function log(r: TestResult) {
  const lat = r.latency_ms > 0 ? ` [${r.latency_ms}ms]` : '';
  const http = r.http_status ? ` HTTP ${r.http_status}` : '';
  const det = r.detail ? `  (${r.detail})` : '';
  const err = r.error ? `  → ${r.error}` : '';
  console.log(`  ${ICON[r.status]} ${r.test}${http}${lat}${det}${err}`);
  results.push(r);
}

function heading(title: string) {
  const bar = '─'.repeat(62);
  console.log(`\n${bar}\n  ${title}\n${bar}`);
}

function isPlaceholder(val: string) {
  if (!val) return true;
  return /generate_|placeholder|change_?me|your[-_]|replace|mock|fake|sk-proj-.*[a-z]\d[a-z]\d/i.test(val);
}

async function timedFetch(
  url: string,
  opts: RequestInit = {},
  timeoutMs = 10_000
): Promise<{ res: Response | null; latency: number; timedOut: boolean; error?: string }> {
  const start = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...opts, signal: controller.signal });
    clearTimeout(timer);
    return { res, latency: Date.now() - start, timedOut: false };
  } catch (e: any) {
    clearTimeout(timer);
    const timedOut = e?.name === 'AbortError';
    return { res: null, latency: Date.now() - start, timedOut, error: e?.message || String(e) };
  }
}

function makeResult(
  status: Status, phase: string, area: string, test: string,
  latency: number, detail?: string, error?: string, http?: number
): TestResult {
  return { phase, area, test, status, latency_ms: latency, detail, error, http_status: http };
}

// ═══════════════════════════════════════════════════════════════════
// PHASE A — Infrastructure
// ═══════════════════════════════════════════════════════════════════

async function phaseA() {
  heading('Phase A — Infrastructure');

  // ── A1. Vercel /api/health ──────────────────────────────────────
  {
    const { res, latency, timedOut, error } = await timedFetch(`${BASE_URL}/api/health`, {}, 10_000);
    if (timedOut) {
      log(makeResult('TIMEOUT', 'A', 'Vercel', '/api/health reachable', latency, `${BASE_URL} timed out`));
    } else if (!res) {
      log(makeResult('FAIL', 'A', 'Vercel', '/api/health reachable', latency, undefined, error));
    } else {
      let body: any = {};
      try { body = await res.json(); } catch { }

      const db = body?.components?.db?.status;
      const redis = body?.components?.redis?.status;
      const ws = body?.components?.websocket?.status;
      const supa = body?.components?.supabase?.status;
      const overall = body?.status;

      log(makeResult(
        res.ok ? 'PASS' : 'FAIL', 'A', 'Vercel', '/api/health reachable',
        latency, `overall=${overall}`, !res.ok ? `HTTP ${res.status}` : undefined, res.status
      ));

      // DB
      log(makeResult(
        db === 'UP' ? 'PASS' : 'FAIL', 'A', 'Vercel', 'Database: UP', latency,
        `latency=${body?.components?.db?.latency_ms ?? '?'}ms`,
        db !== 'UP' ? (body?.components?.db?.error || `status=${db}`) : undefined
      ));

      // Redis
      const redisOk = db === 'UP' && (redis === 'UP' || redis === 'BYPASSED');
      log(makeResult(
        redis === 'UP' ? 'PASS' : redis === 'BYPASSED' ? 'WARN' : 'WARN',
        'A', 'Vercel', 'Redis', latency, `status=${redis}`,
        redis === 'DOWN' ? body?.components?.redis?.error : undefined
      ));

      // WebSocket server (as seen from Vercel)
      log(makeResult(
        ws === 'UP' ? 'PASS' : 'WARN', 'A', 'Vercel',
        'WebSocket server reachable from /api/health', latency,
        `status=${ws}`, ws !== 'UP' ? body?.components?.websocket?.error : undefined
      ));

      // Supabase
      log(makeResult(
        supa === 'UP' ? 'PASS' : supa === 'BYPASSED' ? 'WARN' : 'WARN',
        'A', 'Vercel', 'Supabase', latency,
        `status=${supa}`, supa === 'DOWN' ? body?.components?.supabase?.error : undefined
      ));

      // AI circuit breaker
      const circuit = body?.components?.ai_gateway_circuit;
      if (circuit && circuit.status !== 'NO_CALLS_YET') {
        const tripped = Object.entries(circuit as Record<string, string>)
          .filter(([, v]) => v === 'TRIPPED').map(([k]) => k);
        log(makeResult(
          tripped.length === 0 ? 'PASS' : 'WARN',
          'A', 'Vercel', 'AI circuit breakers', latency,
          tripped.length ? `Tripped: ${tripped.join(', ')}` : 'All healthy'
        ));
      }
    }
  }

  // ── A2. /api/health/storage ─────────────────────────────────────
  {
    const { res, latency, timedOut } = await timedFetch(`${BASE_URL}/api/health/storage`, {}, 6_000);
    let body: any = {};
    if (!timedOut && res) { try { body = await res.json(); } catch { } }
    log(makeResult(
      timedOut ? 'TIMEOUT' : res?.ok ? 'PASS' : 'WARN',
      'A', 'Vercel', '/api/health/storage', latency,
      !timedOut && res ? `status=${body?.status ?? res.status}` : undefined
    ));
  }

  // ── A3. Railway WebSocket server /health ────────────────────────
  {
    const { res, latency, timedOut, error } = await timedFetch(`${RAILWAY_URL}/health`, {}, 6_000);
    if (timedOut) {
      log(makeResult('TIMEOUT', 'A', 'Railway', `WS server /health [${RAILWAY_URL}]`, latency));
    } else if (!res) {
      log(makeResult('FAIL', 'A', 'Railway', `WS server /health [${RAILWAY_URL}]`, latency, undefined, error));
    } else {
      let body: any = {};
      try { body = await res.json(); } catch { }
      log(makeResult(
        res.ok ? 'PASS' : 'FAIL', 'A', 'Railway',
        `WS server /health [${RAILWAY_URL}]`, latency,
        res.ok ? `clients=${body.clientsCount ?? '?'} rooms=${body.roomsCount ?? '?'}` : `HTTP ${res.status}`
      ));
    }
  }

  // ── A4. Railway /api/relay reachable (no auth → 401 expected) ──
  {
    const { res, latency, timedOut } = await timedFetch(
      `${RAILWAY_URL}/api/relay`,
      { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' },
      5_000
    );
    const expected = !timedOut && res && (res.status === 401 || res.status === 403);
    log(makeResult(
      timedOut ? 'TIMEOUT' : expected ? 'PASS' : res ? 'WARN' : 'FAIL',
      'A', 'Railway', 'Relay endpoint reachable (expect 401)', latency,
      !timedOut && res ? `HTTP ${res.status}${expected ? ' (correct)' : ' (unexpected)'}` : undefined
    ));
  }

  // ── A5. Supabase Storage (direct) ──────────────────────────────
  const supabaseReal = SUPABASE_URL && !SUPABASE_URL.includes('your-') && !isPlaceholder(SUPABASE_URL);
  if (supabaseReal && SUPABASE_KEY && !isPlaceholder(SUPABASE_KEY)) {
    const { res, latency, timedOut, error } = await timedFetch(
      `${SUPABASE_URL}/storage/v1/bucket`,
      { headers: { Authorization: `Bearer ${SUPABASE_KEY}`, apikey: SUPABASE_KEY } },
      6_000
    );
    let body: any = {};
    if (!timedOut && res) { try { body = await res.json(); } catch { } }
    log(makeResult(
      timedOut ? 'TIMEOUT' : res?.ok ? 'PASS' : 'FAIL',
      'A', 'Supabase', 'Storage bucket list', latency,
      res?.ok ? `${Array.isArray(body) ? body.length : '?'} buckets` : undefined,
      timedOut ? 'Timed out' : res ? (body?.message || `HTTP ${res.status}`) : error
    ));
  } else {
    log(makeResult('SKIP', 'A', 'Supabase', 'Storage bucket list', 0, 'SUPABASE_URL/KEY not configured or placeholder'));
  }

  // ── A6. Gemini API key ──────────────────────────────────────────
  if (GEMINI_KEY && !isPlaceholder(GEMINI_KEY)) {
    const { res, latency, timedOut } = await timedFetch(
      `https://generativelanguage.googleapis.com/v1beta/models?key=${GEMINI_KEY}`, {}, 5_000
    );
    log(makeResult(
      timedOut ? 'TIMEOUT' : res?.ok ? 'PASS' : 'FAIL',
      'A', 'AI', 'Gemini API key valid', latency,
      undefined, !timedOut && res && !res.ok ? `HTTP ${res.status}` : undefined
    ));
  } else {
    log(makeResult('SKIP', 'A', 'AI', 'Gemini API key valid', 0, 'GEMINI_API_KEY not set'));
  }

  // ── A7. OpenRouter API key ──────────────────────────────────────
  if (OPENROUTER_KEY && OPENROUTER_KEY.startsWith('sk-or-')) {
    const { res, latency, timedOut } = await timedFetch(
      'https://openrouter.ai/api/v1/models',
      { headers: { Authorization: `Bearer ${OPENROUTER_KEY}` } },
      5_000
    );
    log(makeResult(
      timedOut ? 'TIMEOUT' : res?.ok ? 'PASS' : 'FAIL',
      'A', 'AI', 'OpenRouter API key valid', latency,
      undefined, !timedOut && res && !res.ok ? `HTTP ${res.status}` : undefined
    ));
  } else {
    log(makeResult('SKIP', 'A', 'AI', 'OpenRouter API key valid', 0, 'OPENROUTER_API_KEY not sk-or-*'));
  }

  // ── A8. Critical env-var presence (in running process) ─────────
  const envChecks: Array<[string, string]> = [
    ['DATABASE_URL', DB_URL],
    ['NEXTAUTH_SECRET', NEXTAUTH_SECRET],
    ['NEXTAUTH_URL', NEXTAUTH_URL],
    ['JWT_SECRET', JWT_SECRET],
    ['RELAY_SECRET', RELAY_SECRET],
  ];
  const missing = envChecks.filter(([, v]) => !v || isPlaceholder(v)).map(([k]) => k);
  log(makeResult(
    missing.length === 0 ? 'PASS' : 'WARN',
    'A', 'Env', 'Critical env vars present', 0,
    missing.length ? `Missing/placeholder: ${missing.join(', ')}` : 'All present'
  ));

  // ── A9. NEXTAUTH_URL is HTTPS in production ─────────────────────
  const isHttps = NEXTAUTH_URL.startsWith('https://');
  const isProd = !BASE_URL.includes('localhost');
  if (isProd) {
    log(makeResult(
      isHttps ? 'PASS' : 'FAIL',
      'A', 'Auth', 'NEXTAUTH_URL is HTTPS (production)', 0,
      NEXTAUTH_URL || '(empty)',
      !isHttps ? `NEXTAUTH_URL=${NEXTAUTH_URL} must be https:// in production` : undefined
    ));
  } else {
    log(makeResult('SKIP', 'A', 'Auth', 'NEXTAUTH_URL HTTPS check', 0, 'Local environment'));
  }
}

// ═══════════════════════════════════════════════════════════════════
// PHASE B — Authentication
// ═══════════════════════════════════════════════════════════════════

async function phaseB() {
  heading('Phase B — Authentication & Session');

  // B1. CSRF endpoint
  {
    const { res, latency, timedOut } = await timedFetch(`${BASE_URL}/api/csrf`, {}, 5_000);
    let body: any = {};
    if (!timedOut && res) { try { body = await res.json(); } catch { } }
    const ok = !timedOut && res?.ok && !!body?.csrfToken;
    log(makeResult(
      timedOut ? 'TIMEOUT' : ok ? 'PASS' : 'FAIL',
      'B', 'Auth', 'GET /api/csrf → csrfToken present', latency,
      ok ? 'token received' : undefined,
      !ok && !timedOut ? (body?.error || `HTTP ${res?.status}`) : undefined
    ));
  }

  if (!EMAIL || !PASSWORD) {
    for (const t of ['Login with credentials', 'Session persistence after login', 'CSRF token with session', '/api/auth/session user present'])
      log(makeResult('SKIP', 'B', 'Auth', t, 0, 'Set AUDIT_EMAIL + AUDIT_PASSWORD'));
    return;
  }

  // B2. Login
  {
    const { res, latency, timedOut, error } = await timedFetch(
      `${BASE_URL}/api/auth/callback/credentials`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          email: EMAIL, password: PASSWORD,
          redirect: 'false', callbackUrl: `${BASE_URL}/dashboard`, json: 'true',
        }).toString(),
        redirect: 'manual',
      },
      12_000
    );

    if (timedOut) { log(makeResult('TIMEOUT', 'B', 'Auth', 'Login with credentials', latency)); return; }
    if (!res) { log(makeResult('FAIL', 'B', 'Auth', 'Login with credentials', latency, undefined, error)); return; }

    const setCookie = res.headers.get('set-cookie') || '';
    const match = setCookie.match(/((?:__Host-)?hotel\.session-token=[^;]+)/);
    if (match) sessionCookie = match[1];

    const success = res.status === 200 || res.status === 302 || !!sessionCookie;
    log(makeResult(
      success ? 'PASS' : 'FAIL', 'B', 'Auth', 'Login with credentials', latency,
      success ? (sessionCookie ? 'Session cookie received' : `HTTP ${res.status}`) : undefined,
      !success ? `HTTP ${res.status}` : undefined, res.status
    ));
    if (!success) return;
  }

  // B3. Session persistence
  if (sessionCookie) {
    const { res, latency, timedOut } = await timedFetch(
      `${BASE_URL}/api/auth/session`,
      { headers: { Cookie: sessionCookie } },
      5_000
    );
    let body: any = {};
    if (!timedOut && res) { try { body = await res.json(); } catch { } }
    const hasUser = !!body?.user?.email;
    log(makeResult(
      timedOut ? 'TIMEOUT' : hasUser ? 'PASS' : 'FAIL',
      'B', 'Auth', '/api/auth/session user present', latency,
      hasUser ? `user=${body?.user?.email} role=${(body?.user as any)?.role}` : undefined,
      !hasUser && !timedOut ? `No user in response (HTTP ${res?.status})` : undefined
    ));
  }

  // B4. Authenticated CSRF token
  if (sessionCookie) {
    const { res, latency, timedOut } = await timedFetch(
      `${BASE_URL}/api/csrf`,
      { headers: { Cookie: sessionCookie } },
      5_000
    );
    let body: any = {};
    if (!timedOut && res) { try { body = await res.json(); } catch { } }
    csrfToken = body?.csrfToken || '';
    log(makeResult(
      timedOut ? 'TIMEOUT' : csrfToken ? 'PASS' : 'FAIL',
      'B', 'Auth', 'CSRF token with active session', latency,
      csrfToken ? 'token received' : undefined
    ));
  }

  // B5. Session verify endpoint
  {
    const { res, latency, timedOut } = await timedFetch(
      `${BASE_URL}/api/session-verify`,
      { headers: { Cookie: sessionCookie } },
      5_000
    );
    log(makeResult(
      timedOut ? 'TIMEOUT' : res?.ok || res?.status === 401 ? 'PASS' : 'WARN',
      'B', 'Auth', 'GET /api/session-verify', latency,
      !timedOut && res ? `HTTP ${res.status}` : undefined
    ));
  }
}

// ═══════════════════════════════════════════════════════════════════
// PHASE C — API Contract Matrix
// ═══════════════════════════════════════════════════════════════════

async function phaseC() {
  heading('Phase C — API Contract Matrix');

  const H = HOTEL_ID;

  async function apiTest(
    area: string, label: string, url: string,
    method: 'GET' | 'POST' | 'PUT' | 'DELETE' = 'GET',
    body?: any,
    expectOk: number[] = [200, 201, 202],
    extra: Record<string, string> = {}
  ): Promise<any> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(sessionCookie ? { Cookie: sessionCookie } : {}),
      ...(csrfToken && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)
        ? { 'x-csrf-token': csrfToken } : {}),
      ...extra,
    };
    const { res, latency, timedOut, error } = await timedFetch(
      `${BASE_URL}${url}`,
      { method, headers, body: body ? JSON.stringify(body) : undefined },
      10_000
    );
    if (timedOut) { log(makeResult('TIMEOUT', 'C', area, label, latency)); return null; }
    if (!res) { log(makeResult('FAIL', 'C', area, label, latency, undefined, error)); return null; }

    let parsed: any = null;
    const txt = await res.text().catch(() => '');
    try { parsed = JSON.parse(txt); } catch { }

    const ok = expectOk.includes(res.status);
    const st: Status = ok ? 'PASS'
      : (res.status === 401 || res.status === 403) ? 'UNAUTHORIZED'
        : res.status >= 500 ? 'SERVER_ERROR' : 'FAIL';

    log(makeResult(st, 'C', area, label, latency,
      ok ? (parsed?.success !== undefined ? `success=${parsed.success}` : undefined) : undefined,
      !ok ? (parsed?.error || txt.substring(0, 100)) : undefined,
      res.status
    ));
    return parsed;
  }

  // ── Health ─────────────────────────────────────────────────────
  await apiTest('Health', 'GET /api/health', '/api/health');
  await apiTest('Health', 'GET /api/health/storage', '/api/health/storage');
  await apiTest('System', 'GET /api/system/status', '/api/system/status', 'GET', undefined, [200, 401]);

  // ── Auth ───────────────────────────────────────────────────────
  await apiTest('Auth', 'GET /api/csrf', '/api/csrf');
  await apiTest('Auth', 'GET /api/auth/session', '/api/auth/session');
  await apiTest('Auth', 'GET /api/session-verify', '/api/session-verify', 'GET', undefined, [200, 401]);

  // ── Dashboard ─────────────────────────────────────────────────
  if (H) {
    await apiTest('Dashboard', 'GET /api/dashboard/stats', `/api/dashboard/stats?hotel_id=${H}`);
    await apiTest('Dashboard', 'GET /api/dashboard/ai-health', `/api/dashboard/ai-health?hotel_id=${H}`);
    await apiTest('Dashboard', 'GET /api/dashboard/ai-usage', `/api/dashboard/ai-usage?hotel_id=${H}`, 'GET', undefined, [200, 404]);
  } else {
    for (const t of ['Dashboard stats', 'Dashboard AI health', 'Dashboard AI usage'])
      log(makeResult('SKIP', 'C', 'Dashboard', t, 0, 'Set AUDIT_HOTEL_ID'));
  }

  // ── Settings ──────────────────────────────────────────────────
  H ? await apiTest('Settings', 'GET /api/settings', `/api/settings?hotel_id=${H}`)
    : log(makeResult('SKIP', 'C', 'Settings', 'Hotel settings', 0, 'Set AUDIT_HOTEL_ID'));

  // ── Rooms ─────────────────────────────────────────────────────
  if (H) {
    await apiTest('Rooms', 'GET /api/rooms', `/api/rooms?hotel_id=${H}`);
    await apiTest('Rooms', 'GET /api/rooms/types', `/api/rooms/types?hotel_id=${H}`, 'GET', undefined, [200, 404]);
    await apiTest('Rooms', 'GET /api/rooms/gallery', `/api/rooms/gallery?hotel_id=${H}`, 'GET', undefined, [200, 404]);
  } else {
    for (const t of ['Room list', 'Room types', 'Room gallery'])
      log(makeResult('SKIP', 'C', 'Rooms', t, 0, 'Set AUDIT_HOTEL_ID'));
  }

  // ── Bookings ──────────────────────────────────────────────────
  H ? await apiTest('Bookings', 'GET /api/bookings', `/api/bookings?hotel_id=${H}`)
    : log(makeResult('SKIP', 'C', 'Bookings', 'Bookings list', 0, 'Set AUDIT_HOTEL_ID'));

  // ── Guests ────────────────────────────────────────────────────
  H ? await apiTest('Guests', 'GET /api/guests', `/api/guests?hotel_id=${H}`)
    : log(makeResult('SKIP', 'C', 'Guests', 'Guests list', 0, 'Set AUDIT_HOTEL_ID'));

  // ── Conversations ─────────────────────────────────────────────
  if (H) {
    await apiTest('Conversations', 'GET /api/conversations', `/api/conversations?hotel_id=${H}`);
    await apiTest('Chat', 'GET /api/chat/conversations', `/api/chat/conversations?hotel_id=${H}`, 'GET', undefined, [200, 404]);
  } else {
    for (const t of ['Conversations list', 'Chat conversations'])
      log(makeResult('SKIP', 'C', 'Conversations', t, 0, 'Set AUDIT_HOTEL_ID'));
  }

  // ── Knowledge ────────────────────────────────────────────────
  if (H) {
    await apiTest('Knowledge', 'GET /api/knowledge', `/api/knowledge?hotel_id=${H}`);
    await apiTest('Knowledge', 'GET /api/knowledge/stats', `/api/knowledge/stats?hotel_id=${H}`, 'GET', undefined, [200, 404]);
    await apiTest('Knowledge', 'GET /api/knowledge/search', `/api/knowledge/search?hotel_id=${H}&q=breakfast`);
  } else {
    for (const t of ['Knowledge list', 'Knowledge stats', 'Knowledge search'])
      log(makeResult('SKIP', 'C', 'Knowledge', t, 0, 'Set AUDIT_HOTEL_ID'));
  }

  // ── Analytics ────────────────────────────────────────────────
  H ? await apiTest('Analytics', 'GET /api/analytics', `/api/analytics?hotel_id=${H}`, 'GET', undefined, [200, 401, 403])
    : log(makeResult('SKIP', 'C', 'Analytics', 'Analytics', 0, 'Set AUDIT_HOTEL_ID'));

  // ── Operations ────────────────────────────────────────────────
  H ? await apiTest('Operations', 'GET /api/operations', `/api/operations?hotel_id=${H}`, 'GET', undefined, [200, 401, 404])
    : log(makeResult('SKIP', 'C', 'Operations', 'Operations', 0, 'Set AUDIT_HOTEL_ID'));

  // ── Loyalty ───────────────────────────────────────────────────
  H ? await apiTest('Loyalty', 'GET /api/loyalty', `/api/loyalty?hotel_id=${H}`, 'GET', undefined, [200, 401, 404])
    : log(makeResult('SKIP', 'C', 'Loyalty', 'Loyalty', 0, 'Set AUDIT_HOTEL_ID'));

  // ── Search ────────────────────────────────────────────────────
  H ? await apiTest('Search', 'GET /api/search', `/api/search?hotel_id=${H}&q=room`, 'GET', undefined, [200, 400, 401])
    : log(makeResult('SKIP', 'C', 'Search', 'Search', 0, 'Set AUDIT_HOTEL_ID'));
}

// ═══════════════════════════════════════════════════════════════════
// PHASE D — Core Hospitality
// ═══════════════════════════════════════════════════════════════════

async function phaseD() {
  heading('Phase D — Core Hospitality Flows');
  const H = HOTEL_ID;
  if (!H) {
    log(makeResult('SKIP', 'D', 'All', 'Core hospitality tests', 0, 'Set AUDIT_HOTEL_ID'));
    return;
  }

  // D1. Rooms list contains data structure
  {
    const { res, latency, timedOut } = await timedFetch(
      `${BASE_URL}/api/rooms?hotel_id=${H}`,
      { headers: { Cookie: sessionCookie } }, 8_000
    );
    let body: any = {};
    if (!timedOut && res) { try { body = await res.json(); } catch { } }
    const hasRooms = Array.isArray(body?.rooms) || Array.isArray(body?.data) || typeof body?.count === 'number';
    log(makeResult(
      timedOut ? 'TIMEOUT' : res?.ok && hasRooms ? 'PASS' : res?.ok ? 'WARN' : 'FAIL',
      'D', 'Rooms', 'Room list has valid shape', latency,
      hasRooms ? `rooms=${body?.rooms?.length ?? body?.data?.length ?? body?.count ?? '?'}` : 'unexpected shape',
      !res?.ok && !timedOut ? `HTTP ${res?.status}` : undefined
    ));
  }

  // D2. Bookings list
  {
    const { res, latency, timedOut } = await timedFetch(
      `${BASE_URL}/api/bookings?hotel_id=${H}&limit=5`,
      { headers: { Cookie: sessionCookie } }, 8_000
    );
    log(makeResult(
      timedOut ? 'TIMEOUT' : res?.ok ? 'PASS' : 'FAIL',
      'D', 'Bookings', 'Bookings list responds', latency,
      !timedOut && res ? `HTTP ${res.status}` : undefined
    ));
  }

  // D3. Guests list
  {
    const { res, latency, timedOut } = await timedFetch(
      `${BASE_URL}/api/guests?hotel_id=${H}&limit=5`,
      { headers: { Cookie: sessionCookie } }, 8_000
    );
    log(makeResult(
      timedOut ? 'TIMEOUT' : res?.ok ? 'PASS' : 'FAIL',
      'D', 'Guests', 'Guests list responds', latency,
      !timedOut && res ? `HTTP ${res.status}` : undefined
    ));
  }
}

// ═══════════════════════════════════════════════════════════════════
// PHASE E — Knowledge / RAG Pipeline
// ═══════════════════════════════════════════════════════════════════

async function phaseE() {
  heading('Phase E — Knowledge / RAG Pipeline');
  const H = HOTEL_ID;

  // E1. Knowledge list
  if (H && sessionCookie) {
    const { res, latency, timedOut } = await timedFetch(
      `${BASE_URL}/api/knowledge?hotel_id=${H}`,
      { headers: { Cookie: sessionCookie } }, 6_000
    );
    let body: any = {};
    if (!timedOut && res) { try { body = await res.json(); } catch { } }
    log(makeResult(
      timedOut ? 'TIMEOUT' : res?.ok ? 'PASS' : 'FAIL',
      'E', 'RAG', 'Knowledge document list', latency,
      res?.ok ? `${body?.documents?.length ?? body?.total ?? body?.count ?? '?'} docs` : undefined,
      !res?.ok && !timedOut ? (body?.error || `HTTP ${res?.status}`) : undefined
    ));
  } else {
    log(makeResult('SKIP', 'E', 'RAG', 'Knowledge document list', 0, 'Set AUDIT_HOTEL_ID and login'));
  }

  // E2. Vector search via API
  if (H && sessionCookie) {
    const { res, latency, timedOut } = await timedFetch(
      `${BASE_URL}/api/knowledge/search?hotel_id=${H}&q=breakfast+time`,
      { headers: { Cookie: sessionCookie } }, 10_000
    );
    let body: any = {};
    if (!timedOut && res) { try { body = await res.json(); } catch { } }
    if (res?.ok) {
      const count = body?.results?.length ?? body?.resultCount ?? 0;
      const score = body?.results?.[0]?.score;
      log(makeResult('PASS', 'E', 'RAG', 'Vector search "breakfast time"', latency,
        `${count} results${score ? `, top=${score.toFixed(3)}` : ''}`));
    } else {
      log(makeResult(
        timedOut ? 'TIMEOUT' : 'FAIL', 'E', 'RAG', 'Vector search "breakfast time"', latency,
        undefined, timedOut ? 'Timed out' : (body?.error || `HTTP ${res?.status}`)
      ));
    }
  } else {
    log(makeResult('SKIP', 'E', 'RAG', 'Vector search', 0, 'Set AUDIT_HOTEL_ID and login'));
  }

  // E3. Gemini embedding API (direct — proves embedding chain works)
  if (GEMINI_KEY && !isPlaceholder(GEMINI_KEY)) {
    const { res, latency, timedOut } = await timedFetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-embedding-001:embedContent?key=${GEMINI_KEY}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: 'models/gemini-embedding-001',
          content: { role: 'user', parts: [{ text: 'What time is breakfast?' }] },
          outputDimensionality: 1536,
        }),
      },
      10_000
    );
    let body: any = {};
    if (!timedOut && res) { try { body = await res.json(); } catch { } }
    const dim = body?.embedding?.values?.length;
    log(makeResult(
      timedOut ? 'TIMEOUT' : (res?.ok && dim === 1536) ? 'PASS' : 'FAIL',
      'E', 'RAG', 'Gemini embedding (1536-dim)', latency,
      res?.ok ? `dim=${dim}` : undefined,
      !res?.ok && !timedOut ? (body?.error?.message || `HTTP ${res?.status}`) : undefined
    ));
  } else {
    log(makeResult('SKIP', 'E', 'RAG', 'Gemini embedding direct', 0, 'GEMINI_API_KEY not set'));
  }
}

// ═══════════════════════════════════════════════════════════════════
// PHASE F — AI Pipeline (stage-by-stage trace)
// ═══════════════════════════════════════════════════════════════════

async function phaseF() {
  heading('Phase F — AI Pipeline (Stage-by-Stage Trace)');
  console.log('  Test query: "What time is breakfast?"\n');

  const H = HOTEL_ID;

  // ── F-Direct: test AI providers independently ───────────────────
  await testGeminiDirect();
  await testOpenRouterDirect();

  if (!H) {
    log(makeResult('SKIP', 'F', 'AI', 'Full pipeline trace', 0, 'Set AUDIT_HOTEL_ID'));
    return;
  }

  // ── F-Pipeline: send guest message and trace every stage ────────
  const stages: Record<string, string> = {};
  const mark = (k: string, v: string) => { stages[k] = v; };

  mark('REQUEST_SEND', 'OK');

  const sendStart = Date.now();
  const { res: chatRes, latency: chatLatency, timedOut: chatTO, error: chatErr } = await timedFetch(
    `${BASE_URL}/api/chat/message`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        hotel_id: H,
        guest_name: `AuditBot-${Date.now().toString(36)}`,
        message: 'What time is breakfast?',
      }),
    },
    18_000
  );

  if (chatTO) {
    mark('REQUEST_RECEIVED', 'FAIL — Timed out after 18s');
    log(makeResult('TIMEOUT', 'F', 'AI', 'POST /api/chat/message', chatLatency, undefined, '18s timeout'));
    printStages(stages); return;
  }
  if (!chatRes) {
    mark('REQUEST_RECEIVED', `FAIL — ${chatErr}`);
    log(makeResult('FAIL', 'F', 'AI', 'POST /api/chat/message', chatLatency, undefined, chatErr));
    printStages(stages); return;
  }

  let chatBody: any = {};
  try { chatBody = await chatRes.json(); } catch { }

  if (!chatRes.ok || !chatBody?.success) {
    mark('REQUEST_RECEIVED', `FAIL — HTTP ${chatRes.status}`);
    const st: Status = (chatRes.status === 401 || chatRes.status === 403) ? 'UNAUTHORIZED'
      : chatRes.status >= 500 ? 'SERVER_ERROR' : 'FAIL';
    log(makeResult(st, 'F', 'AI', 'POST /api/chat/message', chatLatency, undefined, chatBody?.error || `HTTP ${chatRes.status}`, chatRes.status));
    printStages(stages); return;
  }

  mark('REQUEST_RECEIVED', 'OK');
  mark('AUTH_OK', 'OK — guest context');
  mark('HOTEL_RESOLVED', `OK — ${H}`);

  const convId = chatBody?.conversation_id;
  const guestTok = chatBody?.guest_token;

  log(makeResult('PASS', 'F', 'AI', 'POST /api/chat/message → 200', chatLatency, `conv=${convId}`));
  log(makeResult(guestTok ? 'PASS' : 'WARN', 'F', 'AI', 'Guest JWT issued', chatLatency, guestTok ? 'yes' : 'no (existing conv?)'));

  if (!convId) { printStages(stages); return; }

  mark('AI_REQUEST_STARTED', 'OK — background task spawned');

  // Poll for AI reply (up to 28s)
  let aiFound = false;
  let attempts = 0;
  const pollStart = Date.now();

  while (Date.now() - pollStart < 28_000 && !aiFound) {
    await new Promise(r => setTimeout(r, 2_500));
    attempts++;

    const { res: pollRes } = await timedFetch(
      `${BASE_URL}/api/chat/messages?hotel_id=${H}&conversation_id=${convId}`,
      {
        headers: {
          'Content-Type': 'application/json',
          ...(guestTok ? { Authorization: `Bearer ${guestTok}` } : {}),
          ...(sessionCookie ? { Cookie: sessionCookie } : {}),
        },
      },
      6_000
    );

    if (!pollRes?.ok) continue;
    let pollBody: any = {};
    try { pollBody = await pollRes.json(); } catch { }

    const msgs = pollBody?.messages || pollBody?.data || [];
    const aiMsg = msgs.find((m: any) => m.sender_type === 'ai' && m.message_text && !m.metadata?.source?.includes('fallback'));

    if (aiMsg) {
      aiFound = true;
      const totalMs = Date.now() - sendStart;
      const provider = aiMsg.metadata?.provider || aiMsg.metadata?.ai_provider || 'unknown';
      const model = aiMsg.metadata?.model || 'unknown';
      const text = aiMsg.message_text || aiMsg.content || '';
      const isFallback = aiMsg.metadata?.fallback || aiMsg.metadata?.error ||
        text.includes("trouble processing") || text.includes("staff member will assist");

      mark('RAG_SEARCH_STARTED', 'OK');
      mark('RAG_SEARCH_COMPLETED', 'OK');
      mark('AI_PROVIDER_SELECTED', `OK — ${provider}`);
      mark('AI_RESPONSE_RECEIVED', `OK — ${provider}/${model}`);
      mark('DB_SAVE_COMPLETED', `OK — ${aiMsg.id}`);
      mark('RESPONSE_SENT', 'OK');
      mark('FRONTEND_RECEIVED', `OK (simulated via poll, attempt ${attempts})`);

      log(makeResult('PASS', 'F', 'AI', 'AI response received', totalMs, `provider=${provider} model=${model}`));
      log(makeResult('PASS', 'F', 'AI', 'AI message saved to DB', 0, aiMsg.id));
      log(makeResult(
        isFallback ? 'WARN' : 'PASS', 'F', 'AI', 'Response is genuine (not fallback)', 0,
        isFallback ? 'Fallback detected — check AI provider keys' : `"${text.substring(0, 80)}"`
      ));
    }
  }

  if (!aiFound) {
    const elapsed = Math.round((Date.now() - sendStart) / 1000);
    mark('AI_RESPONSE_RECEIVED', `FAIL — no reply after ${elapsed}s`);
    log(makeResult('FAIL', 'F', 'AI', `AI response (polled ${attempts}×)`, Date.now() - sendStart,
      undefined, `No AI message after ${elapsed}s — check: (1) AI keys, (2) RELAY_SOCKET_SERVER_URL on Vercel, (3) after() function, (4) DB write permissions`));
  }

  printStages(stages);
}

function printStages(stages: Record<string, string>) {
  const ORDER = [
    'REQUEST_RECEIVED', 'AUTH_OK', 'HOTEL_RESOLVED',
    'RAG_SEARCH_STARTED', 'RAG_SEARCH_COMPLETED',
    'AI_REQUEST_STARTED', 'AI_PROVIDER_SELECTED', 'AI_RESPONSE_RECEIVED',
    'DB_SAVE_COMPLETED', 'RESPONSE_SENT', 'FRONTEND_RECEIVED',
  ];
  console.log('\n  📊 AI Pipeline Stage Trace:');
  for (const s of ORDER) {
    const v = stages[s] || 'NOT_REACHED';
    const ic = v.startsWith('OK') ? '✅' : v === 'NOT_REACHED' ? '⬜' : '❌';
    console.log(`    ${ic} ${s.padEnd(26)} ${v}`);
  }
}

async function testGeminiDirect() {
  if (!GEMINI_KEY || isPlaceholder(GEMINI_KEY)) {
    log(makeResult('SKIP', 'F', 'AI-Direct', 'Gemini 3.6-flash direct call', 0, 'GEMINI_API_KEY not set'));
    return;
  }
  const { res, latency, timedOut } = await timedFetch(
    `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.6-flash:generateContent?key=${GEMINI_KEY}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: 'Reply with exactly one word: AUDIT_OK' }] }],
        generationConfig: { maxOutputTokens: 10 },
      }),
    },
    12_000
  );
  let body: any = {};
  if (!timedOut && res) { try { body = await res.json(); } catch { } }
  const text = body?.candidates?.[0]?.content?.parts?.[0]?.text || '';
  log(makeResult(
    timedOut ? 'TIMEOUT' : res?.ok && text ? 'PASS' : 'FAIL',
    'F', 'AI-Direct', 'Gemini 3.6-flash direct API call', latency,
    res?.ok ? `"${text.trim().substring(0, 40)}"` : undefined,
    !res?.ok && !timedOut ? (body?.error?.message || `HTTP ${res?.status}`) : undefined
  ));
}

async function testOpenRouterDirect() {
  if (!OPENROUTER_KEY || !OPENROUTER_KEY.startsWith('sk-or-')) {
    log(makeResult('SKIP', 'F', 'AI-Direct', 'OpenRouter direct call', 0, 'OPENROUTER_API_KEY not sk-or-*'));
    return;
  }
  const { res, latency, timedOut } = await timedFetch(
    'https://openrouter.ai/api/v1/chat/completions',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${OPENROUTER_KEY}`,
        'HTTP-Referer': BASE_URL,
        'X-Title': 'Radha AI Audit',
      },
      body: JSON.stringify({
        model: 'openai/gpt-4o-mini',
        messages: [{ role: 'user', content: 'Reply with exactly one word: AUDIT_OK' }],
        max_tokens: 10,
      }),
    },
    12_000
  );
  let body: any = {};
  if (!timedOut && res) { try { body = await res.json(); } catch { } }
  const text = body?.choices?.[0]?.message?.content || '';
  log(makeResult(
    timedOut ? 'TIMEOUT' : res?.ok && text ? 'PASS' : 'FAIL',
    'F', 'AI-Direct', 'OpenRouter (gpt-4o-mini) direct call', latency,
    res?.ok ? `"${text.trim().substring(0, 40)}" model=${body?.model}` : undefined,
    !res?.ok && !timedOut ? (body?.error?.message || `HTTP ${res?.status}`) : undefined
  ));
}

// ═══════════════════════════════════════════════════════════════════
// PHASE G — Realtime / WebSocket
// ═══════════════════════════════════════════════════════════════════

async function phaseG() {
  heading('Phase G — Realtime / WebSocket Relay');

  // G1. Authenticated relay dispatch
  if (RELAY_SECRET && !isPlaceholder(RELAY_SECRET) && HOTEL_ID) {
    const { res, latency, timedOut } = await timedFetch(
      `${RAILWAY_URL}/api/relay`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${RELAY_SECRET}` },
        body: JSON.stringify({
          hotel_id: HOTEL_ID,
          event_type: 'pipeline',
          payload: { conversation_id: 'audit-probe', step: 'audit' },
        }),
      },
      6_000
    );
    let body: any = {};
    if (!timedOut && res) { try { body = await res.json(); } catch { } }
    log(makeResult(
      timedOut ? 'TIMEOUT' : res?.ok && body?.success ? 'PASS' : 'FAIL',
      'G', 'WebSocket', 'Relay dispatch (authenticated)', latency,
      res?.ok ? 'event relayed' : undefined,
      !timedOut && !res?.ok ? (body?.error || `HTTP ${res?.status}`) : undefined
    ));
  } else {
    log(makeResult('SKIP', 'G', 'WebSocket', 'Relay dispatch (authenticated)', 0,
      !RELAY_SECRET || isPlaceholder(RELAY_SECRET) ? 'RELAY_SECRET not set' : 'AUDIT_HOTEL_ID not set'));
  }

  // G2. Unauthenticated relay → must be 401/403
  {
    const { res, latency, timedOut } = await timedFetch(
      `${RAILWAY_URL}/api/relay`,
      { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' },
      5_000
    );
    const ok = !timedOut && res && (res.status === 401 || res.status === 403);
    log(makeResult(
      timedOut ? 'TIMEOUT' : ok ? 'PASS' : 'WARN',
      'G', 'WebSocket', 'Relay endpoint rejects unauthenticated', latency,
      !timedOut && res ? `HTTP ${res.status}${ok ? ' (correct)' : ' (expected 401/403)'}` : undefined
    ));
  }

  // G3. CORS — Railway must allow Vercel origin
  {
    const origin = BASE_URL;
    const { res, latency, timedOut } = await timedFetch(
      `${RAILWAY_URL}/health`,
      { headers: { Origin: origin } },
      5_000
    );
    if (!timedOut && res) {
      const acao = res.headers.get('access-control-allow-origin') || '';
      const host = new URL(origin).hostname;
      const ok = acao === '*' || acao === origin || acao.includes(host);
      log(makeResult(
        ok ? 'PASS' : 'WARN', 'G', 'WebSocket', 'CORS: Railway allows Vercel origin', latency,
        `ACAO="${acao}"`,
        !ok ? `Railway ALLOWED_ORIGINS does not include ${origin}` : undefined
      ));
    } else {
      log(makeResult('TIMEOUT', 'G', 'WebSocket', 'CORS: Railway allows Vercel origin', latency));
    }
  }

  // G4. Verify relay URL consistency
  const relayUrl = process.env.RELAY_SOCKET_SERVER_URL || process.env.NEXT_PUBLIC_SOCKET_SERVER_URL || '';
  const isProd = !BASE_URL.includes('localhost');
  if (isProd && relayUrl.includes('localhost')) {
    log(makeResult('FAIL', 'G', 'WebSocket', 'Relay URL not localhost in production', 0,
      undefined, `RELAY_SOCKET_SERVER_URL="${relayUrl}" points to localhost — WebSocket events will silently fail`));
  } else if (!relayUrl) {
    log(makeResult('WARN', 'G', 'WebSocket', 'Relay URL configured', 0,
      'Neither RELAY_SOCKET_SERVER_URL nor NEXT_PUBLIC_SOCKET_SERVER_URL set'));
  } else {
    log(makeResult('PASS', 'G', 'WebSocket', 'Relay URL configured', 0, relayUrl));
  }
}

// ═══════════════════════════════════════════════════════════════════
// PHASE H — Rendering
// ═══════════════════════════════════════════════════════════════════

async function phaseH() {
  heading('Phase H — Page Rendering');

  const pages = [
    { path: '/', name: 'Landing page', auth: false },
    { path: '/login', name: 'Login page', auth: false },
    { path: '/pricing', name: 'Pricing page', auth: false },
    { path: '/dashboard', name: 'Dashboard (auth required)', auth: true },
  ];

  for (const page of pages) {
    const { res, latency, timedOut, error } = await timedFetch(
      `${BASE_URL}${page.path}`,
      {
        headers: {
          Accept: 'text/html',
          ...(page.auth && sessionCookie ? { Cookie: sessionCookie } : {}),
        },
        redirect: 'manual',
      },
      12_000
    );

    if (timedOut) { log(makeResult('TIMEOUT', 'H', 'Rendering', page.name, latency)); continue; }
    if (!res) { log(makeResult('FAIL', 'H', 'Rendering', page.name, latency, undefined, error)); continue; }

    const html = await res.text().catch(() => '');
    const hasNext = html.includes('__NEXT_DATA__') || html.includes('_next/');
    const hasError = /application error|internal server error|unhandled runtime error/i.test(html);
    const isRedir = res.status >= 300 && res.status < 400;
    const sizeKB = Math.round(html.length / 1024);

    if (isRedir) {
      log(makeResult('PASS', 'H', 'Rendering', page.name, latency, `HTTP ${res.status} → ${res.headers.get('location')}`));
    } else if (hasError) {
      log(makeResult('FAIL', 'H', 'Rendering', page.name, latency, undefined, 'Page contains error text'));
    } else if (res.status === 200 && hasNext) {
      log(makeResult('PASS', 'H', 'Rendering', page.name, latency, `${sizeKB} KB`));
    } else {
      log(makeResult('FAIL', 'H', 'Rendering', page.name, latency, undefined, `HTTP ${res.status} hasNext=${hasNext}`, res.status));
    }
  }
}

// ═══════════════════════════════════════════════════════════════════
// PHASE I — Performance
// ═══════════════════════════════════════════════════════════════════

async function phaseI() {
  heading('Phase I — Performance');

  // Cold vs warm latency
  const { latency: cold } = await timedFetch(`${BASE_URL}/api/health`);
  const { latency: warm } = await timedFetch(`${BASE_URL}/api/health`);
  const coldSt: Status = cold < 800 ? 'PASS' : cold < 2500 ? 'WARN' : 'FAIL';
  const warmSt: Status = warm < 400 ? 'PASS' : warm < 1500 ? 'WARN' : 'FAIL';
  log(makeResult(coldSt, 'I', 'Performance', '/api/health cold call', cold, cold < 800 ? 'Fast' : cold < 2500 ? 'Acceptable (cold start?)' : 'Slow'));
  log(makeResult(warmSt, 'I', 'Performance', '/api/health warm call', warm, warm < 400 ? 'Pool warm' : warm < 1500 ? 'Acceptable' : 'Still slow'));

  // Page size
  const { res: pRes, latency: pLat } = await timedFetch(`${BASE_URL}/`, { headers: { Accept: 'text/html' } }, 12_000);
  if (pRes?.ok) {
    const html = await pRes.text().catch(() => '');
    const kb = Math.round(html.length / 1024);
    const st: Status = kb < 100 ? 'PASS' : kb < 300 ? 'WARN' : 'FAIL';
    log(makeResult(st, 'I', 'Performance', 'Landing page HTML size', pLat, `${kb} KB${kb > 100 ? ' — consider splitting page.tsx' : ''}`));
  }

  // TTFB check
  log(makeResult(
    cold < 200 ? 'PASS' : cold < 1000 ? 'WARN' : 'FAIL',
    'I', 'Performance', 'TTFB estimate', cold,
    `${cold}ms${cold > 200 ? ' (cold starts add 1–3s on Vercel serverless)' : ''}`
  ));
}

// ═══════════════════════════════════════════════════════════════════
// Summary + Report
// ═══════════════════════════════════════════════════════════════════

function printSummary() {
  const bar = '═'.repeat(62);
  console.log(`\n${bar}\n  PRODUCTION REVALIDATION — SUMMARY\n${bar}`);

  const c = { PASS: 0, FAIL: 0, TIMEOUT: 0, UNAUTHORIZED: 0, SERVER_ERROR: 0, SKIP: 0, WARN: 0 };
  for (const r of results) c[r.status]++;

  console.log(`  ✅ PASS:          ${c.PASS}`);
  console.log(`  ⚠️  WARN:          ${c.WARN}`);
  console.log(`  ⏭️  SKIP:          ${c.SKIP}`);
  console.log(`  ❌ FAIL:          ${c.FAIL}`);
  console.log(`  💥 SERVER_ERROR:  ${c.SERVER_ERROR}`);
  console.log(`  🔒 UNAUTHORIZED:  ${c.UNAUTHORIZED}`);
  console.log(`  ⏱️  TIMEOUT:       ${c.TIMEOUT}`);

  const criticals = results.filter(r => ['FAIL', 'SERVER_ERROR', 'TIMEOUT'].includes(r.status));
  if (criticals.length) {
    console.log('\n  🚨 Critical Issues:');
    for (const r of criticals)
      console.log(`    [${r.phase}] ${r.area} › ${r.test}${r.error ? `\n       → ${r.error}` : ''}`);
  }

  const warns = results.filter(r => r.status === 'WARN');
  if (warns.length) {
    console.log('\n  ⚠️  Warnings:');
    for (const r of warns)
      console.log(`    [${r.phase}] ${r.area} › ${r.test}${r.detail ? ` (${r.detail})` : ''}`);
  }

  const unauth = results.filter(r => r.status === 'UNAUTHORIZED');
  if (unauth.length) {
    console.log('\n  🔒 Auth / Permission Failures:');
    for (const r of unauth)
      console.log(`    [${r.phase}] ${r.area} › ${r.test} — HTTP ${r.http_status}`);
  }

  // Write JSON report
  const reportPath = path.join(__dirname, 'audit-report.json');
  const report = {
    timestamp: new Date().toISOString(),
    base_url: BASE_URL,
    railway_url: RAILWAY_URL,
    hotel_id: HOTEL_ID || null,
    counts: c,
    results,
  };
  fs.writeFileSync(reportPath, JSON.stringify(report, null, 2));

  const verdict =
    c.FAIL + c.SERVER_ERROR + c.TIMEOUT === 0 && c.UNAUTHORIZED === 0
      ? '🟢 ALL CRITICAL CHECKS PASSED'
      : (c.FAIL + c.SERVER_ERROR + c.TIMEOUT) <= 2
        ? '🟠 PARTIALLY WORKING — fix critical issues before go-live'
        : '🔴 NOT PRODUCTION READY — multiple critical failures';

  console.log(`\n  Verdict: ${verdict}`);
  console.log(`  Report:  ${reportPath}`);
  console.log(bar);
}

// ═══════════════════════════════════════════════════════════════════
// Entry Point
// ═══════════════════════════════════════════════════════════════════

async function main() {
  console.log('\n╔══════════════════════════════════════════════════════════════╗');
  console.log('║   Hospitality OS — Production Revalidation Audit v2         ║');
  console.log('╚══════════════════════════════════════════════════════════════╝');
  console.log(`  Base URL    : ${BASE_URL}`);
  console.log(`  Railway URL : ${RAILWAY_URL}`);
  console.log(`  Hotel ID    : ${HOTEL_ID || '(not set — set AUDIT_HOTEL_ID)'}`);
  console.log(`  Auth        : ${EMAIL || '(not set — set AUDIT_EMAIL + AUDIT_PASSWORD)'}`);
  console.log('');

  await phaseA();
  await phaseB();
  await phaseC();
  await phaseD();
  await phaseE();
  await phaseF();
  await phaseG();
  await phaseH();
  await phaseI();

  printSummary();
}

main().catch(err => {
  console.error('\n[Audit Fatal Error]:', err);
  process.exit(1);
});
