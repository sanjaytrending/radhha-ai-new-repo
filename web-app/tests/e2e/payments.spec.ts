import { test, expect } from '@playwright/test';
import { Pool } from 'pg';
import * as crypto from 'crypto';

test.describe('7. Payments Verification E2E Suite', () => {
  test.describe.configure({ mode: 'serial' });
  const hotelId = 'cc000000-1111-0000-0000-000000000001'; // Hotel A
  let bookingId = ''; // Dynamically retrieved
  const orderId = 'order_mock_123456';
  const paymentId = 'pay_mock_123456';
  const secretKey = process.env.RAZORPAY_KEY_SECRET || 'mock_razorpay_key_secret_2026';

  let pool: Pool;
  let authCookie: string = '';
  let csrfToken: string = '';

  async function runQuery(sql: string, params: any[] = []) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(`SELECT set_config('app.current_hotel_id', $1, true)`, [hotelId]);
      const res = await client.query(sql, params);
      await client.query('COMMIT');
      return res;
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }
  }

  test.beforeAll(async ({ request }) => {
    // Override env secret for signature validation
    process.env.RAZORPAY_KEY_SECRET = secretKey;

    pool = new Pool({ connectionString: process.env.DATABASE_URL });

    // Fetch dynamic booking ID from existing seeds
    const bookingsRes = await runQuery(`SELECT id FROM bookings WHERE hotel_id = $1 LIMIT 1`, [hotelId]);
    if (bookingsRes.rows.length === 0) {
      throw new Error(`No seeded bookings found for hotel ${hotelId} to run payments test.`);
    }
    bookingId = bookingsRes.rows[0].id;

    // Seed a mock payment record in 'created' status
    await runQuery(
      `INSERT INTO payments (hotel_id, booking_id, razorpay_order_id, amount, currency, status)
       VALUES ($1, $2, $3, 150.00, 'INR', 'created')
       ON CONFLICT (razorpay_order_id) DO NOTHING`,
      [hotelId, bookingId, orderId]
    );

    // Authenticate
    await runQuery(
      `SELECT email FROM users WHERE id = 'cc000000-1111-0000-0000-000000000010'`
    );

    // 1. Get NextAuth CSRF token
    const csrfRes = await request.get('/api/auth/csrf');
    const csrfData = await csrfRes.json();
    const nextAuthCsrfToken = csrfData.csrfToken;
    const csrfCookie = csrfRes.headers()['set-cookie'] || '';
    const cleanCsrfCookie = csrfCookie.split('\n').map(c => c.split(';')[0]).filter(Boolean).join('; ');

    // Login to obtain Cookie
    const callbackRes = await request.post('/api/auth/callback/hotel-credentials', {
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'Cookie': cleanCsrfCookie
      },
      form: { email: 'ua164@alpha.com', password: 'TestP@ss164!', csrfToken: nextAuthCsrfToken, json: 'true' },
    });
    const setCookie = callbackRes.headers()['set-cookie'] || '';
    authCookie = setCookie.split('\n').map(c => c.split(';')[0]).filter(Boolean).join('; ');

    // Decode session token to generate app x-csrf-token
    const match = setCookie.match(/next-auth\.session-token=([^;]+)/);
    const sessionCookieVal = match ? match[1] : '';
    if (sessionCookieVal) {
      const { decode } = await import('next-auth/jwt');
      const decoded = await decode({
        token: sessionCookieVal,
        secret: process.env.NEXTAUTH_SECRET!
      });
      if (decoded && decoded.sessionToken) {
        const { generateCsrfToken } = await import('../../src/lib/security/csrf');
        csrfToken = await generateCsrfToken(decoded.sessionToken as string);
      }
    }
  });

  test.afterAll(async () => {
    // Cleanup
    await runQuery('DELETE FROM payments WHERE razorpay_order_id = $1', [orderId]);
    await pool.end();
  });

  test('Verify Signature Verification and Status Update Lifecycle', async ({ request }) => {
    // Generate valid Razorpay HMAC signature
    const signatureBody = `${orderId}|${paymentId}`;
    const signature = crypto
      .createHmac('sha256', secretKey)
      .update(signatureBody)
      .digest('hex');

    // Trigger API verification route
    const res = await request.post('/api/payments/verify', {
      headers: {
        'Cookie': authCookie,
        'x-csrf-token': csrfToken,
        'Content-Type': 'application/json',
      },
      data: {
        razorpay_order_id: orderId,
        razorpay_payment_id: paymentId,
        razorpay_signature: signature,
      },
    });

    expect(res.status()).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);

    // Verify database row status transitioned to 'captured'
    const checkRes = await runQuery('SELECT status, razorpay_payment_id FROM payments WHERE razorpay_order_id = $1', [orderId]);
    expect(checkRes.rows[0].status).toBe('captured');
    expect(checkRes.rows[0].razorpay_payment_id).toBe(paymentId);
  });

  test('Reject Payment Verification with Invalid Signature', async ({ request }) => {
    const res = await request.post('/api/payments/verify', {
      headers: {
        'Cookie': authCookie,
        'x-csrf-token': csrfToken,
        'Content-Type': 'application/json',
      },
      data: {
        razorpay_order_id: orderId,
        razorpay_payment_id: paymentId,
        razorpay_signature: 'invalid_sig_here_not_matching_hmac',
      },
    });

    expect(res.status()).toBe(400);
  });
});
