import { NextRequest, NextResponse } from 'next/server';
import { getToken } from 'next-auth/jwt';
import { z } from 'zod';
import { db } from '@/lib/db/client';
import {
  enrollGuest, awardPoints, redeemPoints, getGuestLoyalty,
  getTiers, createTier, evaluateTier, getLoyaltyGuests, processExpiringPoints
} from '@/lib/loyalty';

const uuidRegex = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

const awardSchema = z.object({
  guest_id: z.string().regex(uuidRegex),
  points: z.number().int().positive(),
  type: z.enum(['earn', 'bonus', 'referral']),
  reference_type: z.string().optional(),
  reference_id: z.string().optional(),
});

const redeemSchema = z.object({
  guest_id: z.string().regex(uuidRegex),
  points: z.number().int().positive(),
  description: z.string().min(1),
});

const enrollSchema = z.object({
  guest_id: z.string().regex(uuidRegex),
});

const createTierSchema = z.object({
  name: z.string().min(1),
  tier_level: z.number().int().positive(),
  min_points: z.number().int().min(0),
  min_stays: z.number().int().min(0).optional(),
  min_spend: z.number().min(0).optional(),
  benefits: z.record(z.string(), z.unknown()).optional(),
  multiplier: z.number().min(0.1).optional(),
});

export async function GET(req: NextRequest) {
  try {
    const token = await getToken({ req, secret: process.env.NEXTAUTH_SECRET });
    if (!token) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { searchParams } = new URL(req.url);
    const hotelId = searchParams.get('hotel_id');
    const guestId = searchParams.get('guest_id');
    const action = searchParams.get('action') || 'tiers';
    const search = searchParams.get('search') || '';
    const tierFilter = searchParams.get('tier_id');
    const limit = Math.min(parseInt(searchParams.get('limit') || '50'), 200);
    const offset = parseInt(searchParams.get('offset') || '0');

    if (!hotelId) return NextResponse.json({ error: 'hotel_id is required' }, { status: 400 });
    if ((token.role as string) !== 'Super Admin' && token.hotel_id !== hotelId) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    if (action === 'guest' && guestId) {
      const loyalty = await getGuestLoyalty(hotelId, guestId);
      return NextResponse.json({ success: true, loyalty });
    }

    if (action === 'guests') {
      const result = await getLoyaltyGuests(hotelId, { search, tier_id: tierFilter || undefined, limit, offset });
      return NextResponse.json({ success: true, guests: result.rows, total: result.total });
    }

    if (action === 'tiers') {
      const tiers = await getTiers(hotelId);
      return NextResponse.json({ success: true, tiers });
    }

    if (action === 'expiring') {
      const expiring = await db.tenantQuery(
        hotelId,
        `SELECT lp.*, g.name AS guest_name, g.email AS guest_email
         FROM loyalty_points lp
         JOIN guests g ON g.id = lp.guest_id AND g.hotel_id = lp.hotel_id
         WHERE lp.hotel_id = $1
           AND lp.points_balance > 0
           AND lp.updated_at >= CURRENT_TIMESTAMP - INTERVAL '395 days'
           AND lp.updated_at < CURRENT_TIMESTAMP - INTERVAL '365 days'
         ORDER BY lp.updated_at ASC`,
        [hotelId]
      );
      return NextResponse.json({ success: true, expiring: expiring.rows });
    }

    if (action === 'stats') {
      const stats = await db.tenantQuery(
        hotelId,
        `SELECT
           (SELECT COUNT(*) FROM loyalty_points WHERE hotel_id = $1) AS enrolled_guests,
           (SELECT COALESCE(SUM(lifetime_points), 0) FROM loyalty_points WHERE hotel_id = $1) AS total_points_awarded,
           (SELECT COALESCE(SUM(ABS(points)), 0) FROM loyalty_transactions WHERE hotel_id = $1 AND transaction_type = 'redeem') AS points_redeemed,
           (SELECT COUNT(*) FROM loyalty_tiers WHERE hotel_id = $1 AND is_active = true) AS active_tiers
        `,
        [hotelId]
      );
      return NextResponse.json({ success: true, stats: stats.rows[0] });
    }

    return NextResponse.json({ success: true, tiers: await getTiers(hotelId) });
  } catch (err: any) {
    console.error('[API /loyalty] Error:', err);
    return NextResponse.json({ error: err.message || 'Internal Server Error' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const token = await getToken({ req, secret: process.env.NEXTAUTH_SECRET });
    if (!token) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { hotel_id: hotelId, role: userRole } = token as any;
    const body = await req.json();
    const action = body.action || '';

    if (!hotelId) return NextResponse.json({ error: 'hotel_id is required' }, { status: 400 });
    if (userRole !== 'Super Admin' && token.hotel_id !== hotelId) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    if (action === 'enroll') {
      const { guest_id } = enrollSchema.parse(body);
      const loyalty = await enrollGuest(hotelId, guest_id);
      return NextResponse.json({ success: true, loyalty }, { status: 201 });
    }

    if (action === 'award') {
      const { guest_id, points, type, reference_type, reference_id } = awardSchema.parse(body);
      const loyalty = await awardPoints(hotelId, guest_id, points, type,
        reference_type && reference_id ? { type: reference_type, id: reference_id } : undefined
      );
      return NextResponse.json({ success: true, loyalty });
    }

    if (action === 'redeem') {
      const { guest_id, points, description } = redeemSchema.parse(body);
      const loyalty = await redeemPoints(hotelId, guest_id, points, description);
      if (!loyalty) return NextResponse.json({ error: 'Guest not enrolled in loyalty' }, { status: 404 });
      return NextResponse.json({ success: true, loyalty });
    }

    if (action === 'create_tier') {
      const data = createTierSchema.parse(body);
      const tier = await createTier(hotelId, data);
      return NextResponse.json({ success: true, tier }, { status: 201 });
    }

    if (action === 'evaluate') {
      const { guest_id } = enrollSchema.parse(body);
      const tier = await evaluateTier(hotelId, guest_id);
      return NextResponse.json({ success: true, tier });
    }

    if (action === 'process_expiring') {
      const expired = await processExpiringPoints(hotelId);
      return NextResponse.json({ success: true, expired_count: expired });
    }

    return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
  } catch (err: any) {
    if (err instanceof z.ZodError) {
      return NextResponse.json({ error: 'Validation failed', details: err.flatten().fieldErrors }, { status: 400 });
    }
    console.error('[API /loyalty POST] Error:', err);
    return NextResponse.json({ error: err.message || 'Internal Server Error' }, { status: 500 });
  }
}
