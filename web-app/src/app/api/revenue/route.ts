import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { getRevenueDashboard, generateDynamicPricingRecommendations } from '@/lib/revenue';

export async function GET(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }
    const hotelId = (session.user as any).hotel_id;
    if (!hotelId) {
      return NextResponse.json({ success: false, error: 'No hotel associated' }, { status: 400 });
    }

    const days = parseInt(req.nextUrl.searchParams.get('days') || '90');
    const data = await getRevenueDashboard(hotelId, days);

    return NextResponse.json({ success: true, data });
  } catch (err: any) {
    console.error('[Revenue Dashboard]', err);
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
