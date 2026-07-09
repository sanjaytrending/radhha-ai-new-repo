import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { z } from 'zod';
import { validateCoupon } from '@/lib/campaigns/coupons';

const validateSchema = z.object({
  code: z.string().min(1),
  booking_amount: z.number().nonnegative(),
});

export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !session.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json();

    const validation = validateSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json(
        { error: 'Validation failed', details: validation.error.flatten().fieldErrors },
        { status: 400 }
      );
    }

    const { code, booking_amount } = validation.data;
    const result = await validateCoupon(code, booking_amount);

    return NextResponse.json({ ...result, success: true });
  } catch (error: any) {
    console.error('[POST Validate Coupon Error]:', error);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}
