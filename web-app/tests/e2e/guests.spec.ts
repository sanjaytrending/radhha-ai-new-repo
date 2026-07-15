import { test, expect } from '@playwright/test';
import { Pool } from 'pg';

test.describe('4. Guest CRM E2E Suite', () => {
  test.describe.configure({ mode: 'serial' });
  let authCookie: string = '';
  let csrfToken: string = '';
  const hotelId = 'cc000000-1111-0000-0000-000000000001'; // Hotel A
  const roomId = 'cc000000-1111-0000-0000-000000000080'; // Room 164-101

  // Use a unique phone per run to avoid conflicts with leftover data
  const uniquePhone = `+1555${Date.now().toString().slice(-7)}`;
  const createdBookingIds: string[] = [];

  test.beforeAll(async ({ request }) => {
    // 0. Pre-cleanup: cancel any lingering test bookings for this room in our date range
    const pool = new Pool({ connectionString: process.env.DATABASE_URL });
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query("SELECT set_config('app.current_hotel_id', $1, true)", [hotelId]);
      await client.query(
        `UPDATE bookings SET status = 'cancelled'
         WHERE hotel_id = $1 AND room_id = $2 AND status != 'cancelled'
         AND (check_in >= '2026-09-01' AND check_in < '2026-12-01')
         AND guest_id NOT IN (
           SELECT id FROM guests WHERE hotel_id = $1 AND name LIKE 'Alpha164%'
         )`,
        [hotelId, roomId]
      );
      await client.query('COMMIT');
    } catch (e) {
      await client.query('ROLLBACK');
    } finally {
      client.release();
      await pool.end();
    }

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

  test.afterAll(async ({ request }) => {
    // Cleanup bookings
    for (const bookingId of createdBookingIds) {
      await request.patch(`/api/bookings/${bookingId}`, {
        headers: { 'Cookie': authCookie, 'x-csrf-token': csrfToken },
        data: { status: 'cancelled' }
      }).catch(() => { });
    }
  });

  test('Search and filter guests in CRM', async ({ request }) => {
    // 1. Fetch guest list for Hotel A
    const resList = await request.get(`/api/guests?hotel_id=${hotelId}`, {
      headers: { 'Cookie': authCookie },
    });
    expect(resList.status()).toBe(200);
    const bodyList = await resList.json();
    expect(bodyList.success).toBe(true);

    // 2. Search for seeded guest (search for "Alpha164")
    const resSearch = await request.get(`/api/guests?hotel_id=${hotelId}&search=Alpha164`, {
      headers: { 'Cookie': authCookie },
    });
    expect(resSearch.status()).toBe(200);
    const bodySearch = await resSearch.json();
    expect(bodySearch.success).toBe(true);
    expect(bodySearch.guests.length).toBeGreaterThan(0);
    expect(bodySearch.guests[0].name).toContain('Alpha164');
  });

  test('Guest Upsert and Duplicate Phone Number Handling', async ({ request }) => {
    const checkInDate = '2026-09-01';
    const checkOutDate = '2026-09-03';

    // 1. Create a booking with a new guest (unique phone per run)
    const res1 = await request.post('/api/bookings', {
      headers: {
        'Cookie': authCookie,
        'x-csrf-token': csrfToken
      },
      data: {
        room_id: roomId,
        check_in: checkInDate,
        check_out: checkOutDate,
        guest_name: 'Original Name',
        guest_phone: uniquePhone,
        guest_email: 'original@example.com',
      },
    });
    expect(res1.status()).toBe(200);
    const body1 = await res1.json();
    const guestId = body1.booking.guest_id;
    expect(guestId).toBeDefined();
    createdBookingIds.push(body1.booking.id);

    // 2. Create another booking with same phone number but updated name and email
    const res2 = await request.post('/api/bookings', {
      headers: {
        'Cookie': authCookie,
        'x-csrf-token': csrfToken
      },
      data: {
        room_id: roomId,
        check_in: '2026-09-04', // first testing data base
        check_out: '2026-09-06',
        guest_name: 'Updated Name',
        guest_phone: uniquePhone,
        guest_email: 'updated@example.com',
      },
    });
    expect(res2.status()).toBe(200);
    const body2 = await res2.json();
    createdBookingIds.push(body2.booking.id);

    // Verify it resolved to the EXACT SAME guest ID (upserted in-place)
    expect(body2.booking.guest_id).toBe(guestId);

    // 3. Search CRM by the unique phone to verify guest is findable
    const resSearch = await request.get(`/api/guests?hotel_id=${hotelId}&search=${encodeURIComponent(uniquePhone)}`, {
      headers: { 'Cookie': authCookie },
    });
    expect(resSearch.status()).toBe(200);
    const searchBody = await resSearch.json();
    expect(searchBody.guests.length).toBeGreaterThanOrEqual(1);

    // Find the specific guest by ID
    const foundGuest = searchBody.guests.find((g: any) => g.id === guestId);
    expect(foundGuest).toBeDefined();
    expect(foundGuest.name).toBe('Updated Name');
    expect(foundGuest.email).toBe('updated@example.com');
  });
});
