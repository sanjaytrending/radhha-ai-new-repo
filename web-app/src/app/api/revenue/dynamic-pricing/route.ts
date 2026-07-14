import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { calculateDynamicPrice, generateBulkPricingRecommendations } from '@/lib/revenue';

export async function GET(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    const hotelId = (session.user as any).hotel_id;
    if (!hotelId) return NextResponse.json({ success: false, error: 'No hotel' }, { status: 400 });

    const roomTypeId = req.nextUrl.searchParams.get('roomTypeId');
    const date = req.nextUrl.searchParams.get('date') || new Date().toISOString().slice(0, 10);

    if (!roomTypeId) return NextResponse.json({ success: false, error: 'roomTypeId required' }, { status: 400 });

    const result = await calculateDynamicPrice(hotelId, roomTypeId, date);
    return NextResponse.json({ success: true, data: result });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    const hotelId = (session.user as any).hotel_id;
    if (!hotelId) return NextResponse.json({ success: false, error: 'No hotel' }, { status: 400 });

    const body = await req.json();
    const days = body.days || 30;
    const result = await generateBulkPricingRecommendations(hotelId, days);
    return NextResponse.json({ success: true, data: result });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
