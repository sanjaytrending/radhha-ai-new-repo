import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { generateDynamicPricingRecommendations, applyRateRecommendation } from '@/lib/revenue';

export async function POST(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }
    const hotelId = (session.user as any).hotel_id;
    if (!hotelId) {
      return NextResponse.json({ success: false, error: 'No hotel' }, { status: 400 });
    }

    const body = await req.json();
    if (body.action === 'generate') {
      const result = await generateDynamicPricingRecommendations(hotelId);
      return NextResponse.json(result);
    }
    if (body.action === 'apply' && body.recommendation_id) {
      const result = await applyRateRecommendation(hotelId, body.recommendation_id);
      return NextResponse.json(result);
    }

    return NextResponse.json({ success: false, error: 'Invalid action' }, { status: 400 });
  } catch (err: any) {
    console.error('[Revenue Recommendations]', err);
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
