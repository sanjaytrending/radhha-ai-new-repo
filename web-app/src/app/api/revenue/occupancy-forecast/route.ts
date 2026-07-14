import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { calculateOccupancyForecast, getOccupancyForecastSummary } from '@/lib/revenue';

export async function GET(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    const hotelId = (session.user as any).hotel_id;
    if (!hotelId) return NextResponse.json({ success: false, error: 'No hotel' }, { status: 400 });

    const days = parseInt(req.nextUrl.searchParams.get('days') || '30');
    const summary = req.nextUrl.searchParams.get('summary') === 'true';

    if (summary) {
      const result = await getOccupancyForecastSummary(hotelId);
      return NextResponse.json({ success: true, data: result });
    }

    const result = await calculateOccupancyForecast(hotelId, days);
    return NextResponse.json({ success: true, data: result });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
