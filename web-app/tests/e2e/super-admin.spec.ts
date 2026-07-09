import { test, expect } from '@playwright/test';
import { Pool } from 'pg';
import bcrypt from 'bcryptjs';

test.describe('Enterprise Super Admin Portal E2E Suite', () => {
  let pool: Pool;
  const superAdminEmail = 'superadmin_test_enterprise@alpha.com';
  const superAdminPassword = 'SuperAdminPassword123!';
  const normalUserEmail = 'ua164@alpha.com';
  const normalUserPassword = 'TestP@ss164!';
  const hotelId = 'cc000000-1111-0000-0000-000000000001';

  test.beforeAll(async () => {
    const connectionString = 'postgresql://postgres:password@localhost:5432/radha_ai';
    pool = new Pool({ connectionString });
    const passwordHash = bcrypt.hashSync(superAdminPassword, 10);
    
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      // Set current context as empty/global bypass
      await client.query(`SELECT set_config('app.current_hotel_id', '', true)`);
      
      // Ensure Super Admin user exists
      await client.query(
        `INSERT INTO users (id, email, password_hash, role, hotel_id)
         VALUES ('cc000000-2222-0000-0000-000000000170', $1, $2, 'Super Admin', NULL)
         ON CONFLICT (email) DO UPDATE SET password_hash = $2`,
        [superAdminEmail, passwordHash]
      );
      
      // Ensure Hotel A exists
      await client.query(
        `INSERT INTO hotels (id, name, status)
         VALUES ($1, 'Hotel A', 'active')
         ON CONFLICT (id) DO UPDATE SET name = 'Hotel A', status = 'active'`,
        [hotelId]
      );
      
      // Ensure a subscription exists for Hotel A to satisfy plan linkages
      await client.query(
        `INSERT INTO subscriptions (hotel_id, plan_id, plan_type, status, current_period_start, current_period_end, trial_ends_at)
         VALUES ($1, (SELECT id FROM plans WHERE name = 'professional' LIMIT 1), 'professional', 'active', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP + INTERVAL '30 days', CURRENT_TIMESTAMP)
         ON CONFLICT (hotel_id) DO UPDATE SET status = 'active', current_period_end = CURRENT_TIMESTAMP + INTERVAL '30 days'`,
        [hotelId]
      );

      await client.query('COMMIT');
    } catch (err: any) {
      await client.query('ROLLBACK').catch(() => {});
      console.error('[E2E Test Seed Failed]:', err.message);
    } finally {
      client.release();
    }
  });

  test.afterAll(async () => {
    await pool.end();
  });

  test('1. Security Guard - Unauthorized Role Redirected/Forbidden', async ({ page }) => {
    // Login as normal Manager user
    await page.goto('/login');
    await page.fill('#login-email', normalUserEmail);
    await page.fill('#login-password', normalUserPassword);
    await page.click('#login-submit');

    await page.waitForURL('**/dashboard');
    
    // Attempt to access Super Admin dashboard
    await page.goto('/super-admin');
    // Check that we get redirected back to dashboard
    await page.waitForURL('**/dashboard');
    
    // Attempt to call Super Admin API
    const response = await page.request.get('/api/super-admin/dashboard');
    expect(response.status()).toBe(403);
  });

  test('2. Super Admin Login & Portal Executive Dashboard', async ({ page }) => {
    // Logout first
    await page.goto('/login');
    
    // Login as Super Admin
    await page.fill('#login-email', superAdminEmail);
    await page.fill('#login-password', superAdminPassword);
    await page.click('#login-submit');

    // Wait for redirect to dashboard to establish session cookie
    await page.waitForURL('**/dashboard');

    // Now navigate to /super-admin
    await page.goto('/super-admin');
    await page.waitForURL('**/super-admin');

    // Confirm executive dashboard stats load
    await expect(page.locator('h2')).toContainText(/Executive Dashboard/i);
    await expect(page.locator('text=Platform Tenant Health')).toBeVisible();
    await expect(page.locator('text=Total Hotels')).toBeVisible();
    await expect(page.locator('text=Monthly Recurring (MRR)')).toBeVisible();
    await expect(page.locator('text=System Infrastructure Health')).toBeVisible();
  });

  test('3. Hotels Management Search, Plan and Limits Modals', async ({ page }) => {
    // Login as Super Admin
    await page.goto('/login');
    await page.fill('#login-email', superAdminEmail);
    await page.fill('#login-password', superAdminPassword);
    await page.click('#login-submit');

    // Wait for session
    await page.waitForURL('**/dashboard');

    // Navigate to Hotels page
    await page.goto('/super-admin/hotels');
    await page.waitForURL('**/super-admin/hotels');

    // Verify list headers and table elements are loaded
    await expect(page.locator('h2')).toContainText(/Hotels Management/i);
    
    // Search for Hotel A
    const searchInput = page.locator('input[placeholder*="Search hotel name"]');
    await searchInput.fill('Hotel A');
    await page.keyboard.press('Enter');

    // Wait for filtered results
    await expect(page.getByText('Hotel A', { exact: true })).toBeVisible();

    // Open Actions modal for Hotel A by targeting the table row button specifically
    const configButton = page.locator('table tbody tr td button').first();
    await configButton.click();

    // Verify modal elements
    await expect(page.locator('h3:has-text("Admin Operations")')).toBeVisible();
    await expect(page.locator('button:has-text("Login As Hotel")')).toBeVisible();
    await expect(page.locator('button:has-text("Override Limits")')).toBeVisible();
  });

  test('4. SaaS Billing Module Invoices & Audit Trail Log', async ({ page }) => {
    // Login as Super Admin
    await page.goto('/login');
    await page.fill('#login-email', superAdminEmail);
    await page.fill('#login-password', superAdminPassword);
    await page.click('#login-submit');

    // Wait for session
    await page.waitForURL('**/dashboard');

    // Navigate to Billing page
    await page.goto('/super-admin/billing');
    await page.waitForURL('**/super-admin/billing');

    await expect(page.locator('h2')).toContainText(/Billing & Subscriptions/i);
    await expect(page.locator('text=SaaS Platform Invoices')).toBeVisible();
    await expect(page.locator('text=Transactions Log History')).toBeVisible();

    // Navigate to Audit Logs page
    await page.goto('/super-admin/audit');
    await page.waitForURL('**/super-admin/audit');

    await expect(page.locator('h2')).toContainText(/System Audit Logs/i);
    await expect(page.locator('text=Actor User')).toBeVisible();
    await expect(page.locator('text=Action Type')).toBeVisible();
  });
});
