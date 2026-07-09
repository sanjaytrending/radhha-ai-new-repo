import { NextRequest, NextResponse } from 'next/server';
import { getToken } from 'next-auth/jwt';
import { db } from '@/lib/db/client';

export async function GET(req: NextRequest) {
  try {
    const token = await getToken({ req, secret: process.env.NEXTAUTH_SECRET });
    if (!token) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { searchParams } = new URL(req.url);
    const hotelId = searchParams.get('hotel_id');
    const limit = Math.min(parseInt(searchParams.get('limit') || '50'), 200);
    const offset = parseInt(searchParams.get('offset') || '0');
    const minStays = parseInt(searchParams.get('min_stays') || '2');
    const vipOnly = searchParams.get('vip_only') === 'true';
    const search = searchParams.get('search') || '';
    const daysSinceLastStay = parseInt(searchParams.get('recency_days') || '0');

    if (!hotelId) return NextResponse.json({ error: 'hotel_id is required' }, { status: 400 });
    if ((token.role as string) !== 'Super Admin' && token.hotel_id !== hotelId) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const conditions: string[] = [`b.hotel_id = $1`];
    const params: any[] = [hotelId];
    let idx = 2;

    conditions.push(`(SELECT COUNT(*) FROM bookings b2 WHERE b2.guest_id = g.id AND b2.hotel_id = g.hotel_id AND b2.status = 'confirmed') >= $${idx}`);
    params.push(minStays);
    idx++;

    if (vipOnly) {
      conditions.push(`EXISTS (SELECT 1 FROM loyalty_points lp WHERE lp.guest_id = g.id AND lp.hotel_id = g.hotel_id AND lp.points_balance >= 1000)`);
    }

    if (search) {
      conditions.push(`(g.name ILIKE $${idx} OR g.email ILIKE $${idx})`);
      params.push(`%${search}%`);
      idx++;
    }

    if (daysSinceLastStay > 0) {
      conditions.push(`MAX(b.check_in) >= CURRENT_DATE - $${idx}::INTERVAL`);
      params.push(`${daysSinceLastStay} days`);
      idx++;
    }

    const where = conditions.join(' AND ');

    const countRes = await db.tenantQuery(
      hotelId,
      `SELECT COUNT(DISTINCT g.id)::int AS total
       FROM guests g
       JOIN bookings b ON b.guest_id = g.id AND b.hotel_id = g.hotel_id AND b.status = 'confirmed'
       WHERE ${where}`,
      params.slice(0, idx - 1)
    );

    const result = await db.tenantQuery(
      hotelId,
      `SELECT
         g.id, g.name, g.email, g.phone, g.created_at,
         COUNT(DISTINCT b.id) AS stays_count,
         MAX(b.check_in) AS last_stay_date,
         COALESCE(SUM(b.total_amount), 0) AS total_spend,
         gp.food_preferences, gp.language_preference, gp.room_choice AS preferred_room,
         gp.bed_type, gp.special_requests,
         lp.points_balance, lp.lifetime_points,
         lt.name AS tier_name,
         (SELECT ARRAY_AGG(DISTINCT unnest) FROM (
           SELECT UNNEST(gp.food_preferences)
         ) sub) AS favorite_amenities
       FROM guests g
       JOIN bookings b ON b.guest_id = g.id AND b.hotel_id = g.hotel_id AND b.status = 'confirmed'
       LEFT JOIN guest_preferences gp ON gp.guest_id = g.id AND gp.hotel_id = g.hotel_id
       LEFT JOIN loyalty_points lp ON lp.guest_id = g.id AND lp.hotel_id = g.hotel_id
       LEFT JOIN loyalty_tiers lt ON lt.id = lp.current_tier_id
       WHERE ${where}
       GROUP BY g.id, g.name, g.email, g.phone, g.created_at,
                gp.food_preferences, gp.language_preference, gp.room_choice,
                gp.bed_type, gp.special_requests,
                lp.points_balance, lp.lifetime_points, lt.name
       ORDER BY MAX(b.check_in) DESC NULLS LAST
       LIMIT $${idx} OFFSET $${idx + 1}`,
      [...params, limit, offset]
    );

    const guests = result.rows.map((row: any) => ({
      id: row.id,
      name: row.name,
      email: row.email,
      phone: row.phone,
      created_at: row.created_at,
      stays_count: parseInt(row.stays_count) || 0,
      last_stay_date: row.last_stay_date,
      total_spend: parseFloat(row.total_spend) || 0,
      preferred_room: row.preferred_room,
      food_preferences: row.food_preferences || [],
      language_preference: row.language_preference || 'en',
      bed_type: row.bed_type,
      special_requests: row.special_requests,
      points_balance: row.points_balance || 0,
      tier_name: row.tier_name,
      is_vip: (row.points_balance || 0) >= 1000,
    }));

    return NextResponse.json({
      success: true,
      guests,
      total: countRes.rows[0]?.total ?? 0,
    });
  } catch (err: any) {
    console.error('[API /guests/returning] Error:', err);
    return NextResponse.json({ error: err.message || 'Internal Server Error' }, { status: 500 });
  }
}
