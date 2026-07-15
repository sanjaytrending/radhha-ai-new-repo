import { test, expect } from '@playwright/test';
import { Pool } from 'pg';

test.describe('3. Booking Flow E2E Suite', () => {
  test.describe.configure({ mode: 'serial' });
  let authCookie: string = '';
  let csrfToken: string = '';
  const hotelId = 'cc000000-1111-0000-0000-000000000001'; // Hotel A
  const roomId = 'cc000000-1111-0000-0000-000000000080'; // Room 164-101

  // Track bookings to clean up
  const createdBookingIds: string[] = [];

  test.beforeAll(async ({ request }) => {
    // 0. Pre-cleanup: cancel any lingering non-seeded test bookings on this room
    const pool = new Pool({ connectionString: process.env.DATABASE_URL });
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query("SELECT set_config('app.current_hotel_id', $1, true)", [hotelId]);
      await client.query(
        `UPDATE bookings SET status = 'cancelled'
         WHERE hotel_id = $1 AND room_id = $2 AND status != 'cancelled'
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

    // 2. Obtain auth cookie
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
    // Cancel all bookings created during this test run
    for (const bookingId of createdBookingIds) {
      await request.patch(`/api/bookings/${bookingId}`, {
        headers: { 'Cookie': authCookie, 'x-csrf-token': csrfToken },
        data: { status: 'cancelled' }
      }).catch(() => {});
    }
  });

  test('E2E Booking Lifecycle (Create, Query, Edit, Cancel)', async ({ request }) => {
    const checkInDate = '2026-08-01';
    const checkOutDate = '2026-08-05';

    // 1. Check Availability
    const availRes = await request.get(`/api/bookings/availability?hotel_id=${hotelId}&check_in=${checkInDate}&check_out=${checkOutDate}`, {
      headers: { 'Cookie': authCookie },
    });
    expect(availRes.status()).toBe(200);
    const availBody = await availRes.json();
    expect(availBody.success).toBe(true);

    // 2. Create Booking
    const createRes = await request.post('/api/bookings', {
      headers: {
        'Cookie': authCookie,
        'x-csrf-token': csrfToken
      },
      data: {
        room_id: roomId,
        check_in: checkInDate,
        check_out: checkOutDate,
        discount_amount: 10,
        source: 'walk_in',
        guest_name: 'John Playwright',
        guest_phone: '+1555010099',
        guest_email: 'john.playwright@example.com',
        amount_paid: '698.00',
        payment_method: 'Cash',
      },
    });

    expect(createRes.status()).toBe(200);
    const createBody = await createRes.json();
    expect(createBody.success).toBe(true);
    const booking = createBody.booking;
    expect(booking.id).toBeDefined();
    expect(booking.status).toBe('confirmed');
    createdBookingIds.push(booking.id);

    // 3. Edit Booking - update to checked_in
    const editRes = await request.patch(`/api/bookings/${booking.id}`, {
      headers: {
        'Cookie': authCookie,
        'x-csrf-token': csrfToken
      },
      data: {
        status: 'checked_in',
      },
    });
    expect(editRes.status()).toBe(200);
    const editBody = await editRes.json();
    expect(editBody.success).toBe(true);
    expect(editBody.booking.status).toBe('checked_in');

    // 4. Overlap Prevention (Verify booking for same room on overlapping dates is blocked)
    const duplicateRes = await request.post('/api/bookings', {
      headers: {
        'Cookie': authCookie,
        'x-csrf-token': csrfToken
      },
      data: {
        room_id: roomId,
        check_in: '2026-08-02',
        check_out: '2026-08-04',
        guest_name: 'Overlapping Guest',
        guest_phone: '+1555010088',
      },
    });
    expect(duplicateRes.status()).toBe(409); // Conflict

    // 5. Cancel Booking directly (checked_in -> cancelled is valid for staff override)
    const cancelRes = await request.patch(`/api/bookings/${booking.id}`, {
      headers: {
        'Cookie': authCookie,
        'x-csrf-token': csrfToken
      },
      data: { status: 'cancelled' },
    });
    expect(cancelRes.status()).toBe(200);
    const cancelBody = await cancelRes.json();
    expect(cancelBody.success).toBe(true);
    expect(cancelBody.booking.status).toBe('cancelled');
    // Remove from cleanup list since it's already cancelled
    const idx = createdBookingIds.indexOf(booking.id);
    if (idx !== -1) createdBookingIds.splice(idx, 1);
  });

  test('Check-in Checkout Date Edge-case validation', async ({ request }) => {
    // Booking A checkout date matches Booking B check-in date (should be allowed)
    const checkInDate1 = '2026-11-10';
    const checkOutDate1 = '2026-11-15';
    const checkInDate2 = '2026-11-15';
    const checkOutDate2 = '2026-11-20';

    // Create Booking A
    const resA = await request.post('/api/bookings', {
      headers: {
        'Cookie': authCookie,
        'x-csrf-token': csrfToken
      },
      data: {
        room_id: roomId,
        check_in: checkInDate1,
        check_out: checkOutDate1,
        guest_name: 'Edge Guest A',
        guest_phone: '+1555020011',
      },
    });
    expect(resA.status()).toBe(200);
    const bodyA = await resA.json();
    createdBookingIds.push(bodyA.booking.id);

    // Create Booking B (check-in on checkout of A — should succeed!)
    const resB = await request.post('/api/bookings', {
      headers: {
        'Cookie': authCookie,
        'x-csrf-token': csrfToken
      },
      data: {
        room_id: roomId,
        check_in: checkInDate2,
        check_out: checkOutDate2,
        guest_name: 'Edge Guest B',
        guest_phone: '+1555020022',
      },
    });
    expect(resB.status()).toBe(200); // Should succeed!
    const bodyB = await resB.json();
    createdBookingIds.push(bodyB.booking.id);
  });
});
