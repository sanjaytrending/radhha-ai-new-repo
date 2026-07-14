import { test, expect } from '@playwright/test';

test.describe('8. Dashboard & Analytics E2E Suite', () => {
  test.beforeEach(async ({ page }) => {
    // Authenticate and go to dashboard
    await page.goto('/login');
    await page.fill('#login-email', 'ua164@alpha.com');
    await page.fill('#login-password', 'TestP@ss164!');
    await page.click('#login-submit');
    await page.waitForURL('**/dashboard');
  });

  test('Verify KPI Widgets Load Stats on Main Dashboard', async ({ page }) => {
    // Wait for loader to disappear
    await expect(page.locator('text=Syncing Property Management System')).not.toBeVisible({ timeout: 15000 });

    // Click Builder Tab
    await page.click('button:has-text("BUILDER")');

    // Assert summary numbers display correctly
    await expect(page.locator('h1')).toBeVisible();
    
    // Check for KPI statistics containers
    const cards = page.locator('div:has-text("PMS Status"), div:has-text("Active Revenue"), div:has-text("Setup Actions")');
    await expect(cards.first()).toBeVisible();
  });

  test('Verify Analytics Page and No Mock PMS Aggregate Fallback UI', async ({ page }) => {
    // Go to analytics page
    await page.goto('/dashboard/analytics');

    // Confirm that the page does not crash and renders clean database-driven elements
    await expect(page.locator('h1')).toContainText(/Analytics/i);
    
    // Wait for the loader to finish loading metrics
    await expect(page.locator('text=Loading property metrics...')).not.toBeVisible({ timeout: 15000 });

    // Renders either database-drawn charts or shows clean empty state
    const emptyState = page.locator('text=No staff activity logged for this period').first();
    const metricsContent = page.locator('div:has-text("Gross Property Revenues"), div:has-text("Occupancy vs Target")').first();
    
    // Renders one of the valid states (data or clean no-data fallback)
    const isStateVisible = (await emptyState.isVisible()) || (await metricsContent.isVisible());
    expect(isStateVisible).toBe(true);

    // Verify there are no remaining debug strings from mock PMS fallbacks
    const fallbackText = page.locator('text=PMS fallback data, text=Mock PMS').first();
    await expect(fallbackText).not.toBeVisible();
  });
});
