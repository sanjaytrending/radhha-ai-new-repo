import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { getAvailableRoomsForDate } from '@/lib/revenue';

export async function GET(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }
    const hotelId = (session.user as any).hotel_id;
    if (!hotelId) {
      return NextResponse.json({ success: false, error: 'No hotel' }, { status: 400 });
    }

    const dateStr = req.nextUrl.searchParams.get('date') || new Date().toISOString().slice(0, 10);
    const result = await getAvailableRoomsForDate(hotelId, dateStr);

    return NextResponse.json({ success: true, data: result });
  } catch (err: any) {
    console.error('[Revenue Availability]', err);
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
