import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { z } from 'zod';
import { db } from '@/lib/db/client';
import { createCoupon } from '@/lib/campaigns/coupons';

const createCouponSchema = z.object({
  discount_type: z.enum(['percentage', 'fixed']),
  discount_value: z.number().positive(),
  min_booking_amount: z.number().nonnegative().optional(),
  max_discount: z.number().nonnegative().optional(),
  usage_limit: z.number().int().positive().optional(),
  valid_from: z.string(),
  valid_until: z.string(),
  guest_id: z.string().optional(),
  campaign_id: z.string().optional(),
  code: z.string().optional(),
});

export async function GET(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !session.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { hotel_id: hotelId } = session.user as any;
    const { searchParams } = new URL(req.url);
    const campaignId = searchParams.get('campaign_id');
    const isActive = searchParams.get('is_active');
    const guestId = searchParams.get('guest_id');

    const conditions: string[] = ['hotel_id = $1'];
    const params: any[] = [hotelId];
    let idx = 2;

    if (campaignId) {
      conditions.push(`campaign_id = $${idx}`);
      params.push(campaignId);
      idx++;
    }

    if (isActive !== null) {
      conditions.push(`is_active = $${idx}`);
      params.push(isActive === 'true');
      idx++;
    }

    if (guestId) {
      conditions.push(`(guest_id = $${idx} OR guest_id IS NULL)`);
      params.push(guestId);
      idx++;
    }

    const sql = `
      SELECT * FROM coupons
      WHERE ${conditions.join(' AND ')}
      ORDER BY created_at DESC
    `;
    const result = await db.tenantQuery(hotelId, sql, params);

    return NextResponse.json({ success: true, coupons: result.rows });
  } catch (error: any) {
    console.error('[GET Coupons Error]:', error);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !session.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { hotel_id: hotelId } = session.user as any;
    const body = await req.json();

    const validation = createCouponSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json(
        { error: 'Validation failed', details: validation.error.flatten().fieldErrors },
        { status: 400 }
      );
    }

    const coupon = await createCoupon(hotelId, validation.data);

    return NextResponse.json({ success: true, coupon }, { status: 201 });
  } catch (error: any) {
    console.error('[POST Coupon Error]:', error);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}
