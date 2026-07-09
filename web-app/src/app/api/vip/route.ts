import { NextRequest, NextResponse } from 'next/server';
import { getToken } from 'next-auth/jwt';
import { db } from '@/lib/db/client';
import { enrollGuest, awardPoints } from '@/lib/loyalty';
import { z } from 'zod';

const uuidRegex = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

export async function GET(req: NextRequest) {
  try {
    const token = await getToken({ req, secret: process.env.NEXTAUTH_SECRET });
    if (!token) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { searchParams } = new URL(req.url);
    const hotelId = searchParams.get('hotel_id');
    const limit = Math.min(parseInt(searchParams.get('limit') || '50'), 200);
    const offset = parseInt(searchParams.get('offset') || '0');
    const search = searchParams.get('search') || '';

    if (!hotelId) return NextResponse.json({ error: 'hotel_id is required' }, { status: 400 });
    if ((token.role as string) !== 'Super Admin' && token.hotel_id !== hotelId) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const params: any[] = [hotelId];
    let idx = 2;
    let searchClause = '';
    if (search) {
      searchClause = `AND (g.name ILIKE $${idx} OR g.email ILIKE $${idx})`;
      params.push(`%${search}%`);
      idx++;
    }

    const countRes = await db.tenantQuery(
      hotelId,
      `SELECT COUNT(*)::int AS total FROM guests g
       WHERE g.hotel_id = $1
       AND (EXISTS (SELECT 1 FROM loyalty_points lp WHERE lp.guest_id = g.id AND lp.hotel_id = g.hotel_id AND lp.points_balance >= 1000))
       ${searchClause}`,
      params
    );

    const result = await db.tenantQuery(
      hotelId,
      `SELECT
         g.id, g.name, g.email, g.phone, g.created_at,
         lp.points_balance, lp.lifetime_points,
         lt.name AS tier_name,
         gp.food_preferences, gp.language_preference, gp.room_choice, gp.special_requests,
         COUNT(DISTINCT b.id) AS total_bookings,
         MAX(b.check_in) AS last_stay,
         COALESCE(SUM(b.total_amount), 0) AS total_spend
       FROM guests g
       LEFT JOIN loyalty_points lp ON lp.guest_id = g.id AND lp.hotel_id = g.hotel_id
       LEFT JOIN loyalty_tiers lt ON lt.id = lp.current_tier_id
       LEFT JOIN guest_preferences gp ON gp.guest_id = g.id AND gp.hotel_id = g.hotel_id
       LEFT JOIN bookings b ON b.guest_id = g.id AND b.hotel_id = g.hotel_id AND b.status = 'confirmed'
       WHERE g.hotel_id = $1
         AND lp.points_balance >= 1000
         ${searchClause}
       GROUP BY g.id, g.name, g.email, g.phone, g.created_at,
                lp.points_balance, lp.lifetime_points, lt.name,
                gp.food_preferences, gp.language_preference, gp.room_choice, gp.special_requests
       ORDER BY lp.points_balance DESC NULLS LAST
       LIMIT $${idx} OFFSET $${idx + 1}`,
      [...params, limit, offset]
    );

    return NextResponse.json({
      success: true,
      guests: result.rows,
      total: countRes.rows[0]?.total ?? 0
    });
  } catch (err: any) {
    console.error('[API /vip] Error:', err);
    return NextResponse.json({ error: err.message || 'Internal Server Error' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const token = await getToken({ req, secret: process.env.NEXTAUTH_SECRET });
    if (!token) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { hotel_id: hotelId, role: userRole } = token as any;
    const body = await req.json();

    if (!hotelId) return NextResponse.json({ error: 'hotel_id is required' }, { status: 400 });
    if (userRole !== 'Super Admin' && token.hotel_id !== hotelId) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const { guest_id } = body;
    if (!guest_id || !uuidRegex.test(guest_id)) {
      return NextResponse.json({ error: 'Valid guest_id is required' }, { status: 400 });
    }

    if (body.action === 'add_vip') {
      await enrollGuest(hotelId, guest_id);
      await awardPoints(hotelId, guest_id, 1000, 'bonus', { type: 'vip_assignment', id: guest_id });
      return NextResponse.json({ success: true, message: 'VIP status added' });
    }

    if (body.action === 'remove_vip') {
      await db.tenantQuery(
        hotelId,
        `UPDATE loyalty_points SET points_balance = 0, updated_at = CURRENT_TIMESTAMP
         WHERE hotel_id = $1 AND guest_id = $2`,
        [hotelId, guest_id]
      );
      return NextResponse.json({ success: true, message: 'VIP status removed' });
    }

    return NextResponse.json({ error: 'Invalid action. Use add_vip or remove_vip.' }, { status: 400 });
  } catch (err: any) {
    console.error('[API /vip POST] Error:', err);
    return NextResponse.json({ error: err.message || 'Internal Server Error' }, { status: 500 });
  }
}
