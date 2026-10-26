import { spawn, ChildProcess } from 'child_process';
import path from 'path';

async function testStandaloneProductionServer() {
  console.log('====================================================');
  console.log('  JJ NEXUS — STANDALONE PRODUCTION RUNTIME TEST   ');
  console.log('====================================================\n');

  const standaloneDir = path.join(process.cwd(), '.next/standalone');
  const serverPath = path.join(standaloneDir, 'server.js');

  const env: NodeJS.ProcessEnv = {
    ...process.env,
    NODE_ENV: 'production',
    PORT: '3005',
    DATABASE_URL: 'postgresql://postgres:postgres@localhost:5433/jjnexus_prod_test',
    NEXTAUTH_SECRET: 'test_nextauth_secret_key_32_chars_long_12345',
    NEXTAUTH_URL: 'http://localhost:3005',
    JWT_SECRET: 'test_jwt_secret_key_32_chars_long_1234567',
    INTERNAL_API_SECRET: 'test_internal_api_secret_key_32_chars_long',
    REDIS_URL: 'redis://localhost:6379',
    RELAY_SECRET: 'test_relay_secret_key_32_chars_long_12345',
    ENCRYPTION_KEY: '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
    CRON_SECRET: 'test_cron_secret_key_32_chars_long_1234567',
    STORAGE_PROVIDER: 'supabase',
    SUPABASE_URL: 'https://pfjujlzfwswujyjnvlup.supabase.co',
    SUPABASE_SERVICE_ROLE_KEY: 'test_supabase_service_role_key_32_chars_at_least',
    OPENAI_API_KEY: 'sk-test-openai-key-32-chars-long-12345',
    NEXT_PUBLIC_SOCKET_SERVER_URL: 'http://localhost:4000',
  };

  console.log('[1/4] Spawning standalone Next.js server on port 3005 with NODE_ENV=production...');

  let startupLogs = '';
  const child: ChildProcess = spawn('node', [serverPath], {
    cwd: standaloneDir,
    env,
    stdio: ['ignore', 'pipe', 'pipe']
  });

  child.stdout?.on('data', (data) => {
    const chunk = data.toString();
    startupLogs += chunk;
    process.stdout.write(`[Standalone stdout]: ${chunk}`);
  });

  child.stderr?.on('data', (data) => {
    const chunk = data.toString();
    startupLogs += chunk;
    process.stderr.write(`[Standalone stderr]: ${chunk}`);
  });

  // Wait 6 seconds for server initialization
  await new Promise((r) => setTimeout(r, 6000));

  try {
    // Check /api/health
    console.log('\n[2/4] Testing GET http://localhost:3005/api/health...');
    const healthRes = await fetch('http://localhost:3005/api/health');
    const healthBody = await healthRes.json();
    console.log(`[Health HTTP Status]: ${healthRes.status}`);
    console.log(`[Health JSON Output]:`, JSON.stringify(healthBody, null, 2));

    // Authenticate with POST credentials
    console.log('\n[3/4] Fetching NextAuth CSRF token...');
    const csrfRes = await fetch('http://localhost:3005/api/auth/csrf');
    const csrfData = await csrfRes.json();
    const csrfCookieHeader = csrfRes.headers.getSetCookie().join('; ');
    console.log(`[CSRF Token Obtained]: ${csrfData.csrfToken}`);

    console.log('\n[3b/4] Authenticating POST /api/auth/callback/hotel-credentials (admin@hotel.com)...');
    const authRes = await fetch('http://localhost:3005/api/auth/callback/hotel-credentials', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
        Cookie: csrfCookieHeader
      },
      body: new URLSearchParams({
        csrfToken: csrfData.csrfToken,
        email: 'admin@hotel.com',
        password: 'TestPassword123!',
        json: 'true'
      }),
      redirect: 'manual'
    });

    console.log(`[Auth Response Status]: ${authRes.status}`);
    const setCookieHeaders = authRes.headers.getSetCookie();
    console.log(`[Auth Set-Cookie Headers]:`, setCookieHeaders);

    const sessionCookie = setCookieHeaders.find((c) => c.includes('session-token')) || '';
    const cookieValue = sessionCookie.split(';')[0];
    console.log(`[Extracted Session Cookie]: ${cookieValue}`);

    // Call tenant API with session cookie
    console.log('\n[4/4] Invoking tenant API GET http://localhost:3005/api/rooms with session cookie...');
    const tenantRes = await fetch('http://localhost:3005/api/rooms', {
      headers: {
        Cookie: cookieValue,
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)'
      }
    });

    const tenantBody = await tenantRes.json();
    console.log(`[Tenant API HTTP Status]: ${tenantRes.status}`);
    console.log(`[Tenant API JSON Output]:`, JSON.stringify(tenantBody, null, 2));

    console.log('\n====================================================');
    console.log('       STANDALONE PRODUCTION TEST COMPLETED        ');
    console.log('====================================================');

  } catch (err: any) {
    console.error('[Production Runtime Test Failed]:', err);
  } finally {
    child.kill('SIGTERM');
  }
}

testStandaloneProductionServer().catch(console.error);
