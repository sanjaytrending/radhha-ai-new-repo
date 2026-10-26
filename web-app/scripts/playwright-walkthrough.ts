import { chromium, Browser, Page } from '@playwright/test';
import path from 'path';
import fs from 'fs';

const BASE_URL = 'http://localhost:3000';
const SCREENSHOT_DIR = path.join(process.cwd(), 'screenshots', 'walkthrough');

if (!fs.existsSync(SCREENSHOT_DIR)) {
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
}

interface RouteResult {
  route: string;
  type: string;
  httpStatus: number | null;
  status: 'PASS' | 'FAIL' | 'BLOCKED';
  consoleErrors: string[];
  failedRequests: string[];
  screenshotPath?: string;
  details: string;
}

const results: RouteResult[] = [];

async function auditPage(
  page: Page,
  route: string,
  type: string,
  customAction?: (page: Page) => Promise<void>
): Promise<RouteResult> {
  const consoleErrors: string[] = [];
  const failedRequests: string[] = [];

  const onConsole = (msg: any) => {
    if (msg.type() === 'error') {
      consoleErrors.push(msg.text());
    }
  };

  const onRequestFailed = (req: any) => {
    const failure = req.failure();
    failedRequests.push(`${req.method()} ${req.url()} - ${failure?.errorText || 'failed'}`);
  };

  const onResponse = (res: any) => {
    if (res.status() >= 400 && res.url().startsWith(BASE_URL)) {
      failedRequests.push(`${res.request().method()} ${res.url()} - HTTP ${res.status()}`);
    }
  };

  page.on('console', onConsole);
  page.on('requestfailed', onRequestFailed);
  page.on('response', onResponse);

  let httpStatus: number | null = null;
  let details = 'Loaded successfully';

  try {
    const targetUrl = `${BASE_URL}${route}`;
    console.log(`\n[Auditing Route]: ${route} (${type})...`);
    const resp = await page.goto(targetUrl, { waitUntil: 'networkidle', timeout: 15000 });
    httpStatus = resp?.status() || null;

    if (customAction) {
      await customAction(page);
    }

    const safeFilename = route.replace(/[^a-zA-Z0-9]/g, '_') || 'home';
    const screenshotPath = path.join(SCREENSHOT_DIR, `${safeFilename}.png`);
    await page.screenshot({ path: screenshotPath, fullPage: false });

    // Determine status
    let status: 'PASS' | 'FAIL' | 'BLOCKED' = 'PASS';
    if (httpStatus && httpStatus >= 400) {
      status = 'FAIL';
      details = `HTTP status ${httpStatus}`;
    } else if (consoleErrors.length > 0) {
      // Hydration errors or React unhandled errors
      const criticalErrors = consoleErrors.filter(e => e.includes('Hydration') || e.includes('Error') || e.includes('uncaught'));
      if (criticalErrors.length > 0) {
        status = 'FAIL';
        details = `Console errors: ${criticalErrors.slice(0, 2).join('; ')}`;
      }
    }

    const res: RouteResult = {
      route,
      type,
      httpStatus,
      status,
      consoleErrors,
      failedRequests,
      screenshotPath,
      details
    };

    results.push(res);
    return res;
  } catch (err: any) {
    const res: RouteResult = {
      route,
      type,
      httpStatus: httpStatus || 500,
      status: 'FAIL',
      consoleErrors,
      failedRequests,
      details: `Navigation error: ${err.message}`
    };
    results.push(res);
    return res;
  } finally {
    page.off('console', onConsole);
    page.off('requestfailed', onRequestFailed);
    page.off('response', onResponse);
  }
}

async function runFullWalkthrough() {
  console.log('=============================================================');
  console.log('       JJ NEXUS — PLAYWRIGHT BROWSER WALKTHROUGH RUNNER       ');
  console.log('=============================================================\n');

  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();

  // ── 1. Public Pages Walkthrough ──
  console.log('--- 1. AUDITING PUBLIC PAGES ---');
  await auditPage(page, '/', 'Public');
  await auditPage(page, '/pricing', 'Public');
  await auditPage(page, '/widget', 'Public');
  await auditPage(page, '/onboarding', 'Public');
  await auditPage(page, '/forgot-password', 'Public');
  await auditPage(page, '/reset-password', 'Public');
  await auditPage(page, '/mfa-challenge', 'Public');

  // ── 2. Auth Flows & Login Validation ──
  console.log('\n--- 2. TESTING AUTHENTICATION FLOWS ---');

  // A. Hotel Admin Login
  await auditPage(page, '/login', 'Auth', async (p) => {
    console.log('  - Submitting Hotel Admin Login Form (admin@hotel.com)...');
    await p.fill('input[name="email"], input[type="email"]', 'admin@hotel.com');
    await p.fill('input[name="password"], input[type="password"]', 'LocalAdmin123!');
    await p.click('button[type="submit"]');
    await p.waitForTimeout(2000);
  });

  // Check if session token cookie is set and redirected to dashboard
  const cookies = await context.cookies();
  const hasHotelSession = cookies.some(c => c.name.includes('hotel.session-token') || c.name.includes('next-auth.session-token'));
  console.log(`  - Hotel Admin Cookie Present: ${hasHotelSession}`);
  console.log(`  - Current Page URL: ${page.url()}`);

  // ── 3. Hotel Admin Dashboard Pages ──
  console.log('\n--- 3. AUDITING DASHBOARD PAGES (HOTEL ADMIN) ---');
  const dashboardRoutes = [
    '/dashboard',
    '/dashboard/ai-health',
    '/dashboard/ai-test',
    '/dashboard/analytics',
    '/dashboard/automation',
    '/dashboard/automation/analytics',
    '/dashboard/automation/approvals',
    '/dashboard/automation/circuit-breakers',
    '/dashboard/automation/events',
    '/dashboard/automation/integrations',
    '/dashboard/automation/notifications',
    '/dashboard/automation/scheduler',
    '/dashboard/automation/settings',
    '/dashboard/automation/sla',
    '/dashboard/automation/templates',
    '/dashboard/automation/workflows',
    '/dashboard/automation/workflows/editor',
    '/dashboard/bookings',
    '/dashboard/bookings/calendar',
    '/dashboard/campaigns',
    '/dashboard/channel-manager',
    '/dashboard/chats',
    '/dashboard/executive',
    '/dashboard/guests',
    '/dashboard/guests/returning',
    '/dashboard/health',
    '/dashboard/housekeeping',
    '/dashboard/journey',
    '/dashboard/knowledge',
    '/dashboard/loyalty',
    '/dashboard/operations',
    '/dashboard/operations/assets',
    '/dashboard/operations/incidents',
    '/dashboard/operations/laundry',
    '/dashboard/operations/lost-found',
    '/dashboard/operations/restaurant',
    '/dashboard/operations/scheduling',
    '/dashboard/operations/spa',
    '/dashboard/operations/tasks',
    '/dashboard/operations/transfers',
    '/dashboard/operations/vehicles',
    '/dashboard/rooms',
    '/dashboard/security',
    '/dashboard/segments',
    '/dashboard/settings',
  ];

  for (const route of dashboardRoutes) {
    await auditPage(page, route, 'Dashboard');
  }

  await context.clearCookies();

  // ── 4. Super Admin Portal Walkthrough ──
  console.log('\n--- 4. AUDITING SUPER ADMIN PAGES ---');
  const superAdminContext = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const saPage = await superAdminContext.newPage();

  // Login as Super Admin
  await auditPage(saPage, '/login', 'Auth', async (p) => {
    console.log('  - Submitting Super Admin Login Form (admin@radha.ai)...');
    await p.fill('input[name="email"], input[type="email"]', 'admin@radha.ai');
    await p.fill('input[name="password"], input[type="password"]', 'LocalAdmin123!');
    await p.click('button[type="submit"]');
    await p.waitForTimeout(2000);
  });

  const saRoutes = [
    '/super-admin',
    '/super-admin/ai-usage',
    '/super-admin/alerts',
    '/super-admin/api-usage',
    '/super-admin/audit',
    '/super-admin/automation',
    '/super-admin/billing',
    '/super-admin/broadcasts',
    '/super-admin/coupons',
    '/super-admin/feature-flags',
    '/super-admin/hotels',
    '/super-admin/jobs',
    '/super-admin/logs',
    '/super-admin/storage',
    '/super-admin/support',
    '/super-admin/usage-billing',
    '/super-admin/whatsapp-usage',
  ];

  for (const route of saRoutes) {
    await auditPage(saPage, route, 'Super Admin');
  }

  await browser.close();

  // ── Summary Report ──
  console.log('\n=============================================================');
  console.log('                WALKTHROUGH SUMMARY REPORT                    ');
  console.log('=============================================================\n');

  const passed = results.filter(r => r.status === 'PASS');
  const failed = results.filter(r => r.status === 'FAIL');

  console.log(`TOTAL ROUTES AUDITED: ${results.length}`);
  console.log(`PASS: ${passed.length}`);
  console.log(`FAIL: ${failed.length}\n`);

  if (failed.length > 0) {
    console.log('--- FAILING ROUTES DETAILS ---');
    failed.forEach(f => {
      console.log(`[FAIL] ${f.route} (${f.type})`);
      console.log(`  - Details: ${f.details}`);
      if (f.consoleErrors.length > 0) console.log(`  - Console Errors: ${f.consoleErrors.slice(0, 3).join('\n    ')}`);
      if (f.failedRequests.length > 0) console.log(`  - Failed Network: ${f.failedRequests.slice(0, 3).join('\n    ')}`);
    });
  }

  // Write JSON report artifact
  fs.writeFileSync(path.join(process.cwd(), 'walkthrough-report.json'), JSON.stringify(results, null, 2));
  console.log('\nSaved report to walkthrough-report.json');
}

runFullWalkthrough().catch(err => {
  console.error('Playwright walkthrough failed:', err);
  process.exit(1);
});
