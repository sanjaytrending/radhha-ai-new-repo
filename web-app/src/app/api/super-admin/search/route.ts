import { NextRequest, NextResponse } from 'next/server';
import { getToken } from 'next-auth/jwt';
import { db } from '@/lib/db/client';

/**
 * Super Admin Enterprise Search — /api/super-admin/search
 *
 * Cross-entity search across hotels, users, guests, bookings, and conversations.
 * Authenticated: requires Super Admin role via sa.session-token cookie.
 *
 * TENANT CONTEXT: INTENTIONALLY NON-TENANTED
 * This is a platform-wide search for Super Admins only.
 */

export async function GET(req: NextRequest) {
  try {
    const token = await getToken({ req, secret: process.env.NEXTAUTH_SECRET, cookieName: 'sa.session-token' });
    if (!token || (token as any).role !== 'Super Admin') {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const query = (searchParams.get('q') || '').trim();
    const limit = Math.min(parseInt(searchParams.get('limit') || '10', 10), 25);

    if (!query || query.length < 2) {
      return NextResponse.json({ success: true, results: { hotels: [], users: [], guests: [], bookings: [], conversations: [] } });
    }

    const pattern = `%${query}%`;

    const [hotelsRes, usersRes, guestsRes, bookingsRes, conversationsRes] = await Promise.all([
      db.query(
        `SELECT id, name, status, slug, created_at
         FROM hotels
         WHERE name ILIKE $1 OR slug ILIKE $1
         ORDER BY name ASC
         LIMIT $2`,
        [pattern, limit]
      ),
      db.query(
        `SELECT u.id, u.name, u.email, u.role, u.hotel_id, h.name AS hotel_name
         FROM users u
         LEFT JOIN hotels h ON h.id = u.hotel_id
         WHERE u.name ILIKE $1 OR u.email ILIKE $1
         ORDER BY u.name ASC
         LIMIT $2`,
        [pattern, limit]
      ),
      db.query(
        `SELECT g.id, g.name, g.email, g.phone, g.hotel_id, h.name AS hotel_name
         FROM guests g
         LEFT JOIN hotels h ON h.id = g.hotel_id
         WHERE g.name ILIKE $1 OR g.email ILIKE $1 OR g.phone ILIKE $1
         ORDER BY g.name ASC
         LIMIT $2`,
        [pattern, limit]
      ),
      db.query(
        `SELECT b.id, b.booking_reference, b.status, b.check_in, b.check_out, b.hotel_id,
                h.name AS hotel_name, g.name AS guest_name
         FROM bookings b
         LEFT JOIN hotels h ON h.id = b.hotel_id
         LEFT JOIN guests g ON g.id = b.guest_id
         WHERE b.booking_reference ILIKE $1 OR g.name ILIKE $1
         ORDER BY b.created_at DESC
         LIMIT $2`,
        [pattern, limit]
      ),
      db.query(
        `SELECT c.id, c.platform, c.status, c.hotel_id,
                h.name AS hotel_name, g.name AS guest_name
         FROM conversations c
         LEFT JOIN hotels h ON h.id = c.hotel_id
         LEFT JOIN guests g ON g.id = c.guest_id
         WHERE g.name ILIKE $1 OR c.id::text ILIKE $1
         ORDER BY c.updated_at DESC
         LIMIT $2`,
        [pattern, limit]
      ),
    ]);

    return NextResponse.json({
      success: true,
      query,
      results: {
        hotels: hotelsRes.rows,
        users: usersRes.rows,
        guests: guestsRes.rows,
        bookings: bookingsRes.rows,
        conversations: conversationsRes.rows,
      },
    });
  } catch (err: any) {
    console.error('[Enterprise Search Error]', err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

export const dynamic = 'force-dynamic';
