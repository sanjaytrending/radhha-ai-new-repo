import { test, expect } from '@playwright/test';

test.describe('10. Performance & Concurrency Suite', () => {
  let authCookie: string = '';
  let csrfToken: string = '';
  const hotelId = 'cc000000-1111-0000-0000-000000000001'; // Hotel A
  const roomId = 'cc000000-1111-0000-0000-000000000080'; // Room 164-101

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

  test('Simulate Concurrent Bookings and Double-Booking Prevention', async ({ request }) => {
    const concurrencyLevel = 50; // Use 50 parallel requests for test environment load limit
    const promises: Promise<any>[] = [];
    const checkIn = '2026-10-01';
    const checkOut = '2026-10-05';

    console.log(`Firing ${concurrencyLevel} concurrent booking requests to same room on overlapping dates...`);

    const start = Date.now();
    for (let i = 0; i < concurrencyLevel; i++) {
      promises.push(
        request.post('/api/bookings', {
          headers: {
            'Cookie': authCookie,
            'x-csrf-token': csrfToken
          },
          data: {
            room_id: roomId,
            check_in: checkIn,
            check_out: checkOut,
            guest_name: `Concurrent Booker ${i}`,
            guest_phone: `+1555990${i.toString().padStart(3, '0')}`,
          },
        }).then(async (res) => ({
          status: res.status(),
          body: await res.json().catch(() => ({})),
        }))
      );
    }

    const results = await Promise.all(promises);
    const end = Date.now();
    const duration = end - start;

    let successes = 0;
    let conflicts = 0;
    let errors = 0;

    results.forEach((r) => {
      if (r.status === 200) successes++;
      else if (r.status === 409) conflicts++;
      else errors++;
    });

    console.log(`Concurrent results: successes=${successes}, conflicts=${conflicts}, errors=${errors} in ${duration}ms`);

    // Verify double-booking prevention holds:
    // Exactly one request must succeed (200), all others must fail with 409 conflict
    expect(successes).toBe(1);
    expect(conflicts).toBe(concurrencyLevel - 1);
    expect(errors).toBe(0);

    // Clean up the successful booking
    const successfulBooking = results.find(r => r.status === 200)?.body?.booking;
    if (successfulBooking) {
      await request.patch(`/api/bookings/${successfulBooking.id}`, {
        headers: {
          'Cookie': authCookie,
          'x-csrf-token': csrfToken
        },
        data: { status: 'cancelled' },
      });
    }
  });
});
