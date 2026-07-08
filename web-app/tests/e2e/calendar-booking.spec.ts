import { test, expect } from '@playwright/test';

test.describe('Calendar Booking UI E2E Test', () => {
  test('should create a booking via the calendar cell click modal', async ({ page }) => {
    // Log console errors to identify hangs
    page.on('console', msg => console.log('BROWSER LOG:', msg.text()));
    page.on('pageerror', err => console.error('BROWSER ERROR:', err.message));
    page.on('request', req => console.log('BROWSER REQ:', req.method(), req.url()));
    page.on('response', res => console.log('BROWSER RES:', res.status(), res.url()));

    // 1. Login
    await page.goto('/login');
    await page.fill('#login-email', 'ua164@alpha.com');
    await page.fill('#login-password', 'TestP@ss164!');
    await page.click('button[type="submit"]');
    await page.waitForURL('**/dashboard**');

    // 2. Navigate to calendar
    await page.goto('/dashboard/bookings/calendar');
    await page.waitForLoadState('networkidle');

    // 3. Find an empty cell and click it
    const cell = page.locator('td.cursor-pointer').first();
    await expect(cell).toBeVisible();
    await cell.click();

    // 4. Fill booking creation form
    await page.fill('input[placeholder="John Doe"]', 'Test E2E Guest');
    await page.fill('input[placeholder="+1234567890"]', '+1234567890');
    await page.fill('input[placeholder="john@example.com"]', 'sanju@gmail.com');
    
    // Amount paid and Discount are preset
    // Click "Complete Booking"
    const submitBtn = page.locator('button:has-text("Complete Booking")');
    await submitBtn.click();

    // 5. Assert modal is closed
    await expect(page.locator('text=New Operation')).not.toBeVisible({ timeout: 15000 });
  });
});
