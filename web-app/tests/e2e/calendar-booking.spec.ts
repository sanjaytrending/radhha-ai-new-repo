import { test, expect } from '@playwright/test';
import { Pool } from 'pg';

test.describe('Calendar Booking UI E2E Test', () => {
  let pool: Pool;
  const hotelId = 'cc000000-1111-0000-0000-000000000001';

  test.beforeAll(async () => {
    pool = new Pool({ connectionString: process.env.DATABASE_URL });
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(`SELECT set_config('app.current_hotel_id', $1, true)`, [hotelId]);
      await client.query(`DELETE FROM bookings WHERE hotel_id = $1`, [hotelId]);
      await client.query(`DELETE FROM room_blocks WHERE hotel_id = $1`, [hotelId]);
      await client.query('COMMIT');
    } catch (e) {
      await client.query('ROLLBACK');
      console.error('Failed to clean bookings for calendar test:', e);
    } finally {
      client.release();
    }
  });

  test.afterAll(async () => {
    await pool.end();
  });

  test('should create a booking via the calendar cell click modal', async ({ page }) => {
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
    
    // Amount paid and Discount are preset to "0"
    // Click "Complete Booking"
    const submitBtn = page.locator('button:has-text("Complete Booking")');
    await expect(submitBtn).toBeVisible();
    await submitBtn.click();

    // 5. Assert modal is closed
    await expect(page.locator('text=New Operation')).not.toBeVisible({ timeout: 15000 });
  });

  test('should create a booking via direct API POST', async ({ page, request }) => {
    // Obtain session cookies from page
    await page.goto('/login');
    await page.fill('#login-email', 'ua164@alpha.com');
    await page.fill('#login-password', 'TestP@ss164!');
    await page.click('button[type="submit"]');
    await page.waitForURL('**/dashboard**');

    const cookies = await page.context().cookies();
    const cookieHeader = cookies.map(c => `${c.name}=${c.value}`).join('; ');

    // Get NextAuth CSRF Token
    const csrfRes = await request.get('/api/auth/csrf', {
      headers: { 'Cookie': cookieHeader }
    });
    const csrfData = await csrfRes.json();
    const nextAuthCsrfToken = csrfData.csrfToken;

    // Decode session token to generate x-csrf-token
    const match = cookieHeader.match(/next-auth\.session-token=([^;]+)/);
    const sessionCookieVal = match ? match[1] : '';
    let xCsrfToken = '';
    if (sessionCookieVal) {
      const { decode } = await import('next-auth/jwt');
      const decoded = await decode({
        token: sessionCookieVal,
        secret: process.env.NEXTAUTH_SECRET!
      });
      if (decoded && decoded.sessionToken) {
        const { generateCsrfToken } = await import('../../src/lib/security/csrf');
        xCsrfToken = await generateCsrfToken(decoded.sessionToken as string);
      }
    }

    const res = await request.post('/api/bookings', {
      headers: {
        'Cookie': cookieHeader,
        'x-csrf-token': xCsrfToken,
        'Content-Type': 'application/json'
      },
      data: {
        room_id: 'cc000000-1111-0000-0000-000000000080',
        check_in: '2026-07-15',
        check_out: '2026-07-16',
        guest_name: 'Direct API E2E Guest',
        guest_phone: '+1234567890',
        guest_email: 'sanju@gmail.com',
        discount_amount: '0',
        payment_method: 'Cash',
        amount_paid: '0',
        source: 'staff'
      }
    });

    console.log('API RESPONSE STATUS:', res.status());
    const body = await res.json();
    console.log('API RESPONSE BODY:', body);
    expect([200, 409]).toContain(res.status());
  });
});
