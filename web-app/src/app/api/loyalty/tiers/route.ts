import { NextRequest, NextResponse } from 'next/server';
import { getToken } from 'next-auth/jwt';
import { z } from 'zod';
import { getTiers, createTier, updateTier, deleteTier } from '@/lib/loyalty';
import { db } from '@/lib/db/client';

const uuidRegex = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

const createSchema = z.object({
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

    if (!hotelId) return NextResponse.json({ error: 'hotel_id is required' }, { status: 400 });
    if ((token.role as string) !== 'Super Admin' && token.hotel_id !== hotelId) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const tiers = await getTiers(hotelId);

    const tiersWithCounts = await Promise.all(
      tiers.map(async (tier) => {
        const count = await db.tenantQuery(
          hotelId,
          `SELECT COUNT(*)::int AS count FROM loyalty_points WHERE current_tier_id = $1`,
          [tier.id]
        );
        return { ...tier, member_count: count.rows[0]?.count ?? 0 };
      })
    );

    return NextResponse.json({ success: true, tiers: tiersWithCounts });
  } catch (err: any) {
    console.error('[API /loyalty/tiers] Error:', err);
    return NextResponse.json({ error: err.message || 'Internal Server Error' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const token = await getToken({ req, secret: process.env.NEXTAUTH_SECRET });
    if (!token) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { hotel_id: hotelId, role: userRole } = token as any;
    const body = await req.json();
    const action = body.action || 'create';

    if (!hotelId) return NextResponse.json({ error: 'hotel_id is required' }, { status: 400 });
    if (userRole !== 'Super Admin' && token.hotel_id !== hotelId) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    if (action === 'create') {
      const data = createSchema.parse(body);
      const tier = await createTier(hotelId, data);
      return NextResponse.json({ success: true, tier }, { status: 201 });
    }

    if (action === 'update') {
      const { id, ...data } = body;
      if (!id || !uuidRegex.test(id)) {
        return NextResponse.json({ error: 'Valid tier id is required' }, { status: 400 });
      }
      const tier = await updateTier(hotelId, id, data);
      return NextResponse.json({ success: true, tier });
    }

    if (action === 'delete') {
      const { id } = body;
      if (!id || !uuidRegex.test(id)) {
        return NextResponse.json({ error: 'Valid tier id is required' }, { status: 400 });
      }
      const deleted = await deleteTier(hotelId, id);
      if (!deleted) return NextResponse.json({ error: 'Tier not found' }, { status: 404 });
      return NextResponse.json({ success: true });
    }

    return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
  } catch (err: any) {
    if (err instanceof z.ZodError) {
      return NextResponse.json({ error: 'Validation failed', details: err.flatten().fieldErrors }, { status: 400 });
    }
    console.error('[API /loyalty/tiers POST] Error:', err);
    return NextResponse.json({ error: err.message || 'Internal Server Error' }, { status: 500 });
  }
}
