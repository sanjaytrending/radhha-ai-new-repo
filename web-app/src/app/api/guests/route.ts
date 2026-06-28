import { NextRequest, NextResponse } from 'next/server';
import { getToken } from 'next-auth/jwt';
import { db } from '@/lib/db/client';

export async function GET(req: NextRequest) {
  try {
    const token = await getToken({ req, secret: process.env.NEXTAUTH_SECRET });
    if (!token) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const hotelId = searchParams.get('hotel_id');
    const search = searchParams.get('search') || '';
    const limit = Math.min(parseInt(searchParams.get('limit') || '200'), 500);
    const offset = parseInt(searchParams.get('offset') || '0');

    if (!hotelId) {
      return NextResponse.json({ error: 'hotel_id is required' }, { status: 400 });
    }

    // Multi-tenant check
    if ((token.role as string) !== 'Super Admin' && token.hotel_id !== hotelId) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    // Build search condition
    const searchCondition = search
      ? `AND (g.name ILIKE $2 OR g.phone ILIKE $2 OR g.email ILIKE $2)`
      : '';
    const params: any[] = search
      ? [hotelId, `%${search}%`]
      : [hotelId];

    const result = await db.tenantQuery(
      hotelId,
      `SELECT 
        g.id,
        g.name,
        g.email,
        g.phone,
        g.created_at,
        COUNT(DISTINCT b.id) AS total_bookings,
        COUNT(DISTINCT c.id) AS total_conversations,
        MAX(GREATEST(
          COALESCE(b.created_at, g.created_at),
          COALESCE(c.updated_at, g.created_at)
        )) AS last_activity
      FROM guests g
      LEFT JOIN bookings b ON b.guest_id = g.id AND b.hotel_id = g.hotel_id
      LEFT JOIN conversations c ON c.guest_id = g.id AND c.hotel_id = g.hotel_id
      WHERE g.hotel_id = $1
      ${searchCondition}
      GROUP BY g.id, g.name, g.email, g.phone, g.created_at
      ORDER BY g.created_at DESC
      LIMIT ${limit} OFFSET ${offset}`,
      params
    );

    const guests = result.rows.map(row => ({
      id: row.id,
      name: row.name,
      email: row.email,
      phone: row.phone,
      created_at: row.created_at,
      total_bookings: parseInt(row.total_bookings) || 0,
      total_conversations: parseInt(row.total_conversations) || 0,
      last_activity: row.last_activity,
    }));

    return NextResponse.json({ success: true, guests, total: guests.length });
  } catch (err) {
    console.error('[API /guests] Error:', err);
    return NextResponse.json({ error: 'Failed to fetch guests' }, { status: 500 });
  }
}
