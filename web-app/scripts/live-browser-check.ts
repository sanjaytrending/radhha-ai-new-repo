import { chromium } from '@playwright/test';
import path from 'path';
import fs from 'fs';

const SCREENSHOT_DIR = path.join(process.cwd(), 'screenshots', 'live');
if (!fs.existsSync(SCREENSHOT_DIR)) {
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
}

async function runLiveBrowserCheck() {
  console.log('=== RUNNING LIVE BROWSER INTERACTION CHECK (PLAYWRIGHT) ===\n');

  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();

  // Step 1: Home page
  console.log('[Step 1] Navigating to http://localhost:3000/...');
  await page.goto('http://localhost:3000/', { waitUntil: 'networkidle' });
  const homeTitle = await page.title();
  const homePath = path.join(SCREENSHOT_DIR, '01_homepage.png');
  await page.screenshot({ path: homePath });
  console.log(`  - Page Title: "${homeTitle}"`);
  console.log(`  - Screenshot saved to: ${homePath}`);

  // Step 2: Login page
  console.log('\n[Step 2] Navigating to http://localhost:3000/login...');
  await page.goto('http://localhost:3000/login', { waitUntil: 'networkidle' });
  const loginPath = path.join(SCREENSHOT_DIR, '02_login_page.png');
  await page.screenshot({ path: loginPath });
  console.log(`  - Screenshot saved to: ${loginPath}`);

  // Step 3: Perform Hotel Admin Login
  console.log('\n[Step 3] Logging in as Hotel Admin (admin@hotel.com)...');
  await page.fill('input[type="email"], input[name="email"]', 'admin@hotel.com');
  await page.fill('input[type="password"], input[name="password"]', 'LocalAdmin123!');
  await page.click('button[type="submit"]');

  // Wait for navigation or state update
  await page.waitForTimeout(3000);
  const postLoginUrl = page.url();
  const dashboardPath = path.join(SCREENSHOT_DIR, '03_dashboard_after_login.png');
  await page.screenshot({ path: dashboardPath });
  console.log(`  - Post-login URL: ${postLoginUrl}`);
  console.log(`  - Screenshot saved to: ${dashboardPath}`);

  // Step 4: Super Admin Login
  console.log('\n[Step 4] Logging in as Super Admin (admin@radha.ai)...');
  await context.clearCookies();
  await page.goto('http://localhost:3000/login?portal=super-admin', { waitUntil: 'networkidle' });
  await page.fill('input[type="email"], input[name="email"]', 'admin@radha.ai');
  await page.fill('input[type="password"], input[name="password"]', 'LocalAdmin123!');
  await page.click('button[type="submit"]');

  await page.waitForTimeout(3000);
  const saPostLoginUrl = page.url();
  const saPath = path.join(SCREENSHOT_DIR, '04_super_admin_portal.png');
  await page.screenshot({ path: saPath });
  console.log(`  - Super Admin Post-login URL: ${saPostLoginUrl}`);
  console.log(`  - Screenshot saved to: ${saPath}`);

  await browser.close();
  console.log('\nLIVE BROWSER INTERACTION CHECK COMPLETED SUCCESSFULLY!');
}

runLiveBrowserCheck().catch(err => {
  console.error('Live browser check failed:', err);
  process.exit(1);
});
