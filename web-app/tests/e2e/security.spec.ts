import { test, expect } from '@playwright/test';

test.describe('2. Multi-Tenant Security Suite', () => {
  let authCookie: string = '';

  test.beforeAll(async ({ request }) => {
    // 1. Get NextAuth CSRF token
    const csrfRes = await request.get('/api/auth/csrf');
    const csrfData = await csrfRes.json();
    const nextAuthCsrfToken = csrfData.csrfToken;
    const csrfCookie = csrfRes.headers()['set-cookie'] || '';
    const cleanCsrfCookie = csrfCookie.split('\n').map(c => c.split(';')[0]).filter(Boolean).join('; ');

    // 2. Log in as Hotel A Manager to obtain auth session
    const response = await request.post('/api/auth/callback/hotel-credentials', {
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'Cookie': cleanCsrfCookie
      },
      form: {
        email: 'ua164@alpha.com',
        password: 'TestP@ss164!',
        csrfToken: nextAuthCsrfToken,
        json: 'true',
      },
    });

    const headers = response.headers();
    const setCookie = headers['set-cookie'] || '';
    authCookie = setCookie.split('\n').map(c => c.split(';')[0]).filter(Boolean).join('; ');
  });

  test('Verify Hotel Isolation in List Fetching', async ({ request }) => {
    // Get bookings list as Hotel A Manager
    const res = await request.get('/api/bookings', {
      headers: {
        'Cookie': authCookie,
      },
    });

    expect(res.status()).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);

    // Verify all returned bookings belong to Hotel A (id/hotel_id check)
    // Note: Hotel A is HA ('cc000000-1111-0000-0000-000000000001')
    for (const booking of body.bookings) {
      expect(booking.hotel_id).toBe('cc000000-1111-0000-0000-000000000001');
      expect(booking.hotel_id).not.toBe('dd000000-2222-0000-0000-000000000002'); // Hotel B
    }
  });

  test('Prevent Cross-Hotel Data Access (BOLA / IDOR)', async ({ request }) => {
    // Attempt to access Hotel B Guest CRM Timeline
    // Hotel B Guest GB is 'dd000000-2222-0000-0000-000000000040'
    const resGuest = await request.get('/api/guests/dd000000-2222-0000-0000-000000000040/timeline', {
      headers: {
        'Cookie': authCookie,
      },
    });
    // Should be rejected with 403 Forbidden or 404 Not Found
    expect([403, 404]).toContain(resGuest.status());

    // Attempt to access Hotel B Conversation details
    // Hotel B Conversation CB is 'dd000000-2222-0000-0000-000000000060'
    const resConv = await request.get('/api/chat/messages?conversation_id=dd000000-2222-0000-0000-000000000060', {
      headers: {
        'Cookie': authCookie,
      },
    });
    expect([403, 404]).toContain(resConv.status());
  });

  test('Prevent Unauthorized Session Hijacking / Bypassing credentials', async ({ request }) => {
    // Attempt API access with no session Cookie
    const res = await request.get('/api/bookings');
    expect(res.status()).toBe(401);
  });
});
