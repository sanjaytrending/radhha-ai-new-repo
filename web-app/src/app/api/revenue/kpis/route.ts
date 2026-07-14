import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { calculateRevenueKPIs, getKPIHistory } from '@/lib/revenue';

export async function GET(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    const hotelId = (session.user as any).hotel_id;
    if (!hotelId) return NextResponse.json({ success: false, error: 'No hotel' }, { status: 400 });

    const period = (req.nextUrl.searchParams.get('period') as any) || 'monthly';
    const history = req.nextUrl.searchParams.get('history') === 'true';

    if (history) {
      const limit = parseInt(req.nextUrl.searchParams.get('limit') || '30');
      const result = await getKPIHistory(hotelId, period, limit);
      return NextResponse.json({ success: true, data: result });
    }

    const result = await calculateRevenueKPIs(hotelId, period);
    return NextResponse.json({ success: true, data: result });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
