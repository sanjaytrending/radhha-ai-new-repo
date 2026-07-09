import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { calculateRevenueMetrics } from '@/lib/revenue';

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
    const dateStr = body.date || new Date().toISOString().slice(0, 10);

    const result = await calculateRevenueMetrics(hotelId, dateStr);
    return NextResponse.json(result);
  } catch (err: any) {
    console.error('[Revenue Calculate]', err);
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
