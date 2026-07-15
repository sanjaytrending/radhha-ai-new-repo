import { test, expect } from '@playwright/test';

test.describe('9. API Contract Validation Suite', () => {
  let authCookie: string = '';
  let csrfToken: string = '';
  const hotelId = 'cc000000-1111-0000-0000-000000000001'; // Hotel A

  test.beforeAll(async ({ request }) => {
    // 1. Get NextAuth CSRF token
    const csrfRes = await request.get('/api/auth/csrf');
    const csrfData = await csrfRes.json();
    const nextAuthCsrfToken = csrfData.csrfToken;
    const csrfCookie = csrfRes.headers()['set-cookie'] || '';
    const cleanCsrfCookie = csrfCookie.split('\n').map(c => c.split(';')[0]).filter(Boolean).join('; ');

    // 2. Authenticate
    const response = await request.post('/api/auth/callback/hotel-credentials', {
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'Cookie': cleanCsrfCookie
      },
      form: {
        email: 'ua164@alpha.com',
        password: 'TestP@ss164!',
        csrfToken: nextAuthCsrfToken,
        json: 'true'
      },
    });
    const setCookie = response.headers()['set-cookie'] || '';
    authCookie = setCookie.split('\n').map(c => c.split(';')[0]).filter(Boolean).join('; ');

    // 3. Decode session token to generate app x-csrf-token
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

  test('Public Health Endpoint returns 200 OK', async ({ request }) => {
    const res = await request.get('/api/health');
    expect(res.status()).toBe(200);
    const body = await res.json();
    expect(body.status).toBeDefined();
  });

  test('Enforce 401 Unauthorized for Unauthenticated Requests', async ({ request }) => {
    const endpoints = [
      '/api/bookings',
      `/api/guests?hotel_id=${hotelId}`,
      '/api/payments/verify',
      '/api/settings',
    ];

    for (const url of endpoints) {
      const res = await request.get(url);
      expect(res.status()).toBe(401);
    }
  });

  test('Enforce Zod payload validation errors (400 Bad Request)', async ({ request }) => {
    // Attempt booking creation with invalid room ID format and inverted dates
    const res = await request.post('/api/bookings', {
      headers: {
        'Cookie': authCookie,
        'x-csrf-token': csrfToken
      },
      data: {
        room_id: 'not-a-valid-uuid-format',
        check_in: '2026-08-10',
        check_out: '2026-08-01', // checkout before check-in
        guest_name: 'Invalid Booking',
        guest_phone: '1234',
      },
    });

    expect(res.status()).toBe(400);
    const body = await res.json();
    expect(body.error).toBeDefined();
  });
});
