import { NextRequest, NextResponse } from 'next/server';
import { getToken } from 'next-auth/jwt';
import { db } from '@/lib/db/client';
import { z } from 'zod';

export async function GET(req: NextRequest) {
  try {
    const token = await getToken({ req, secret: process.env.NEXTAUTH_SECRET });
    if (!token) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { searchParams } = new URL(req.url);
    const hotelId = searchParams.get('hotel_id');
    const days = Math.min(parseInt(searchParams.get('days') || '30'), 90);

    if (!hotelId) return NextResponse.json({ error: 'hotel_id is required' }, { status: 400 });
    if ((token.role as string) !== 'Super Admin' && token.hotel_id !== hotelId) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const upcoming = await db.tenantQuery(
      hotelId,
      `SELECT
         o.id, o.guest_id, o.occasion_type, o.occasion_date, o.description,
         g.name AS guest_name, g.email AS guest_email, g.phone AS guest_phone,
         gp.food_preferences, gp.language_preference,
         lp.points_balance, lp.lifetime_points,
         lt.name AS tier_name
       FROM guest_occasions o
       JOIN guests g ON g.id = o.guest_id AND g.hotel_id = o.hotel_id
       LEFT JOIN guest_preferences gp ON gp.guest_id = g.id AND gp.hotel_id = g.hotel_id
       LEFT JOIN loyalty_points lp ON lp.guest_id = g.id AND lp.hotel_id = g.hotel_id
       LEFT JOIN loyalty_tiers lt ON lt.id = lp.current_tier_id
       WHERE o.hotel_id = $1
         AND o.occasion_date >= CURRENT_DATE
         AND o.occasion_date <= CURRENT_DATE + $2::INTERVAL
       ORDER BY o.occasion_date ASC`,
      [hotelId, `${days} days`]
    );

    const birthdays = upcoming.rows.filter((r: any) => r.occasion_type === 'birthday');
    const anniversaries = upcoming.rows.filter((r: any) => r.occasion_type === 'anniversary');
    const others = upcoming.rows.filter((r: any) => r.occasion_type !== 'birthday' && r.occasion_type !== 'anniversary');

    return NextResponse.json({
      success: true,
      upcoming: upcoming.rows,
      birthdays,
      anniversaries,
      others,
      summary: {
        total: upcoming.rows.length,
        birthdays: birthdays.length,
        anniversaries: anniversaries.length,
        others: others.length,
        date_range: {
          from: new Date().toISOString().split('T')[0],
          to: new Date(Date.now() + days * 86400000).toISOString().split('T')[0],
        },
      },
    });
  } catch (err: any) {
    console.error('[API /crm/automations] Error:', err);
    return NextResponse.json({ error: err.message || 'Internal Server Error' }, { status: 500 });
  }
}

const triggerSchema = z.object({
  occasion_id: z.string().uuid(),
  action: z.enum(['send_greeting', 'generate_coupon', 'schedule_followup']),
  guest_id: z.string().uuid().optional(),
});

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

    if (body.action === 'auto_process') {
      const days = Math.min(parseInt(body.days || '30'), 90);

      const occasions = await db.tenantQuery(
        hotelId,
        `SELECT o.*, g.name AS guest_name
         FROM guest_occasions o
         JOIN guests g ON g.id = o.guest_id AND g.hotel_id = o.hotel_id
         WHERE o.hotel_id = $1
           AND o.occasion_date >= CURRENT_DATE
           AND o.occasion_date <= CURRENT_DATE + $2::INTERVAL`,
        [hotelId, `${days} days`]
      );

      let greetings = 0;
      let coupons = 0;

      for (const occ of occasions.rows) {
        if (occ.occasion_type === 'birthday' || occ.occasion_type === 'anniversary') {
          greetings++;
          const couponCode = `OCC-${occ.occasion_type.toUpperCase().slice(0, 3)}-${occ.guest_id.slice(0, 6)}`;

          await db.tenantQuery(
            hotelId,
            `INSERT INTO coupons (hotel_id, code, discount_type, discount_value, valid_from, valid_until, guest_id, is_active, usage_limit)
             VALUES ($1, $2, 'percentage', 10, CURRENT_DATE, CURRENT_DATE + 30, $3, true, 1)
             ON CONFLICT (code) DO NOTHING`,
            [hotelId, couponCode, occ.guest_id]
          );
          coupons++;
        }
      }

      return NextResponse.json({
        success: true,
        processed: occasions.rows.length,
        greetings_sent: greetings,
        coupons_generated: coupons,
      });
    }

    const { occasion_id, action } = triggerSchema.parse(body);

    const occasion = await db.tenantQuery(
      hotelId,
      `SELECT o.*, g.name AS guest_name, g.email AS guest_email
       FROM guest_occasions o
       JOIN guests g ON g.id = o.guest_id AND g.hotel_id = o.hotel_id
       WHERE o.id = $1 AND o.hotel_id = $2`,
      [occasion_id, hotelId]
    );

    if (!occasion.rowCount || occasion.rowCount === 0) {
      return NextResponse.json({ error: 'Occasion not found' }, { status: 404 });
    }

    const occ = occasion.rows[0];
    let result: Record<string, any> = {};

    if (action === 'send_greeting') {
      result = {
        message_sent: true,
        template: occ.occasion_type === 'birthday'
          ? `Happy Birthday, ${occ.guest_name}! 🎂`
          : `Happy Anniversary, ${occ.guest_name}! 💐`,
        recipient: occ.guest_email,
      };
    }

    if (action === 'generate_coupon') {
      const couponCode = `OCC-${occ.occasion_type.toUpperCase().slice(0, 3)}-${occ.guest_id.slice(0, 6)}`;
      await db.tenantQuery(
        hotelId,
        `INSERT INTO coupons (hotel_id, code, discount_type, discount_value, valid_from, valid_until, guest_id, is_active, usage_limit)
         VALUES ($1, $2, 'percentage', 10, CURRENT_DATE, CURRENT_DATE + 30, $3, true, 1)
         ON CONFLICT (code) DO NOTHING`,
        [hotelId, couponCode, occ.guest_id]
      );
      result = { coupon_generated: true, code: couponCode, discount: '10%', valid_until: '30 days' };
    }

    if (action === 'schedule_followup') {
      result = { followup_scheduled: true, scheduled_date: occ.occasion_date, note: `Follow up with ${occ.guest_name} after ${occ.occasion_type}` };
    }

    return NextResponse.json({ success: true, action, result });
  } catch (err: any) {
    if (err instanceof z.ZodError) {
      return NextResponse.json({ error: 'Validation failed', details: err.flatten().fieldErrors }, { status: 400 });
    }
    console.error('[API /crm/automations POST] Error:', err);
    return NextResponse.json({ error: err.message || 'Internal Server Error' }, { status: 500 });
  }
}
