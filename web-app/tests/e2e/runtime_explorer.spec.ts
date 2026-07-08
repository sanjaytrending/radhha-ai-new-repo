import { test, expect } from '@playwright/test';
import * as path from 'path';

test.describe('Consolidated E2E Runtime Explorer', () => {
  const screenshotsDir = path.resolve(process.cwd(), '../runtime-verification/screenshots');

  test('Capture Login Page Screenshot', async ({ page }) => {
    await page.goto('/login');
    await page.waitForLoadState('networkidle').catch(() => {});
    await page.screenshot({ path: path.join(screenshotsDir, 'login.png'), fullPage: true });
    console.log('Saved login page screenshot.');
  });

  test('Capture Onboarding/Signup Page Screenshot', async ({ page }) => {
    await page.goto('/onboarding');
    await page.waitForLoadState('networkidle').catch(() => {});
    await page.screenshot({ path: path.join(screenshotsDir, 'signup.png'), fullPage: true });
    console.log('Saved onboarding/signup page screenshot.');
  });

  test('Perform Login and Navigate Dashboard Pages', async ({ page }) => {
    // 1. Visit Login Page
    await page.goto('/login');
    await page.fill('#login-email', 'admin@hotel.com');
    await page.fill('#login-password', 'password123');
    await page.click('#login-submit');

    // 2. Wait for redirect to dashboard home
    await page.waitForURL('**/dashboard', { timeout: 15000 });
    await page.waitForLoadState('networkidle').catch(() => {});
    await page.screenshot({ path: path.join(screenshotsDir, 'dashboard.png'), fullPage: true });
    console.log('Saved dashboard home screenshot.');

    const pages = [
      { url: '/dashboard/bookings', file: 'bookings.png' },
      { url: '/dashboard/rooms', file: 'rooms.png' },
      { url: '/dashboard/guests', file: 'guests.png' },
      { url: '/dashboard/knowledge', file: 'knowledge.png' },
      { url: '/dashboard/chats', file: 'chat.png' },
      { url: '/dashboard/analytics', file: 'analytics.png' },
      { url: '/dashboard/settings', file: 'settings.png' },
      { url: '/dashboard/security', file: 'security.png' }
    ];

    for (const p of pages) {
      console.log(`Navigating to ${p.url}...`);
      await page.goto(p.url);
      await page.waitForLoadState('networkidle').catch(() => {});
      // Wait an extra half second for animations/charts to settle
      await page.waitForTimeout(1000);
      await page.screenshot({ path: path.join(screenshotsDir, p.file), fullPage: true });
      console.log(`Saved screenshot for ${p.url} to ${p.file}.`);
    }

    // 3. Perform Logout
    console.log('Logging out...');
    const logoutBtn = page.locator('button:has-text("Logout"), a:has-text("Logout"), button:has-text("Sign Out"), a:has-text("Sign Out")').first();
    if (await logoutBtn.isVisible()) {
      await logoutBtn.click();
      await page.waitForURL('**/login');
      console.log('Logged out successfully.');
    }
  });
});
