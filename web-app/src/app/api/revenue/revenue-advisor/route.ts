import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { generateRevenueAdvice, getRevenueAdvisorAdvice, updateAdviceStatus, explainPricingDecision } from '@/lib/revenue';

export async function GET(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    const hotelId = (session.user as any).hotel_id;
    if (!hotelId) return NextResponse.json({ success: false, error: 'No hotel' }, { status: 400 });

    const type = req.nextUrl.searchParams.get('type');

    if (type === 'explain' && req.nextUrl.searchParams.get('roomTypeId') && req.nextUrl.searchParams.get('date')) {
      const roomTypeId = req.nextUrl.searchParams.get('roomTypeId')!;
      const date = req.nextUrl.searchParams.get('date')!;
      const explanation = await explainPricingDecision(hotelId, roomTypeId, date);
      return NextResponse.json({ success: true, data: { explanation } });
    }

    const status = req.nextUrl.searchParams.get('status') || 'active';
    const advice = await getRevenueAdvisorAdvice(hotelId, status);
    return NextResponse.json({ success: true, data: advice });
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

    if (body.action === 'generate') {
      const result = await generateRevenueAdvice(hotelId);
      return NextResponse.json({ success: true, data: result });
    }

    if (body.action === 'update-status' && body.adviceId) {
      const result = await updateAdviceStatus(hotelId, body.adviceId, body.status);
      return NextResponse.json({ success: true, data: result });
    }

    return NextResponse.json({ success: false, error: 'Invalid action' }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
