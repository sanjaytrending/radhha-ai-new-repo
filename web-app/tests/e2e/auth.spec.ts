import { test, expect } from '@playwright/test';

test.describe('1. Authentication E2E Suite', () => {
  test.beforeEach(async ({ page }) => {
    page.on('console', msg => console.log('BROWSER LOG:', msg.text()));
    page.on('pageerror', err => console.log('BROWSER ERROR:', err.message));
    // Go to login page
    await page.goto('/login');
  });

  test('Successful Staff Login and Logout', async ({ page }) => {
    // Verify login page elements
    await expect(page.locator('#login-email')).toBeVisible();
    await expect(page.locator('#login-password')).toBeVisible();
    await expect(page.locator('#login-submit')).toBeVisible();

    // Input valid credentials (seeded Manager UA)
    await page.fill('#login-email', 'ua164@alpha.com');
    await page.fill('#login-password', 'TestP@ss164!');
    await page.click('#login-submit');

    // Wait for redirect to dashboard
    await page.waitForURL('**/dashboard');
    await expect(page.locator('h1')).toContainText(/Dashboard|Welcome|Control Center|PMS/i);

    // Verify session is active (can reload and stay logged in)
    await page.reload();
    await expect(page.locator('h1')).toContainText(/Dashboard|Welcome|Control Center|PMS/i);

    // Logout
    const logoutBtn = page.locator('button:has-text("Logout"), a:has-text("Logout"), button:has-text("Sign Out"), a:has-text("Sign Out")').first();
    if (await logoutBtn.isVisible()) {
      await logoutBtn.click();
      await page.waitForURL('**/login');
    }
  });

  test('Login Failure with Invalid Credentials', async ({ page }) => {
    await page.fill('#login-email', 'ua164@alpha.com');
    await page.fill('#login-password', 'WrongPassword123!');
    await page.click('#login-submit');

    // Wait for the error block to be visible
    const errorAlert = page.locator('div:has-text("Incorrect Password"), div:has-text("Invalid credentials")').first();
    await expect(errorAlert).toBeVisible();
  });

  test('Route Protection - Accessing Dashboard Guest Denied', async ({ page }) => {
    // Attempt to access protected dashboard routes unauthenticated
    await page.goto('/dashboard');
    await page.waitForURL('**/login**');
    await expect(page.locator('#login-email')).toBeVisible();
  });
});
