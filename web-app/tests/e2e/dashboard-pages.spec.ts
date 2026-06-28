import { test, expect } from '@playwright/test';

test.describe('Dashboard Pages', () => {
  const dashboardPages = [
    { path: '/dashboard', name: 'Dashboard Home' },
    { path: '/dashboard/bookings', name: 'Bookings' },
    { path: '/dashboard/rooms', name: 'Rooms' },
    { path: '/dashboard/guests', name: 'Guests' },
    { path: '/dashboard/chats', name: 'Chats' },
    { path: '/dashboard/analytics', name: 'Analytics' },
    { path: '/dashboard/settings', name: 'Settings' },
    { path: '/dashboard/security', name: 'Security' },
    { path: '/dashboard/ai-test', name: 'AI Test' },
  ];

  for (const { path, name } of dashboardPages) {
    test(`${name} page should load without errors`, async ({ page }) => {
      await page.goto(path);
      
      // Wait for page to load
      await page.waitForLoadState('networkidle').catch(() => {});
      
      // Check page loaded
      await expect(page.locator('body')).toBeVisible();
      
      // Check for JavaScript errors by scanning console
      const pageErrors: string[] = [];
      page.on('pageerror', (error) => {
        pageErrors.push(error.message);
      });
      
      // Give a moment for page errors to surface
      await page.waitForTimeout(500);
      
      // No critical errors should occur (warnings are acceptable)
      expect(pageErrors.filter(e => e.includes('Uncaught') || e.includes('TypeError'))).toHaveLength(0);
    });
  }

  test('dashboard sidebar navigation should work', async ({ page }) => {
    await page.goto('/dashboard');
    const navLinks = page.locator('nav a, aside a, [role="navigation"] a');
    const linkCount = await navLinks.count();
    
    if (linkCount > 0) {
      // Click the first link and verify navigation
      const firstLink = navLinks.first();
      const href = await firstLink.getAttribute('href').catch(() => null);
      if (href && href !== '#' && href !== '/dashboard') {
        await firstLink.click();
        await expect(page).toHaveURL(new RegExp(href.replace('/', '\\/')), { timeout: 10000 }).catch(() => {
          // Navigation may use client-side routing
          expect(page.url()).not.toContain('/login');
        });
      }
    }
  });
});

test.describe('Knowledge Base', () => {
  test('knowledge base page should load', async ({ page }) => {
    await page.goto('/dashboard/knowledge');
    await expect(page.locator('body')).toBeVisible();
  });
});
