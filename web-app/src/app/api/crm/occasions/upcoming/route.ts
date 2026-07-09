import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { getUpcomingOccasions } from '@/lib/crm';

export async function GET(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !session.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { hotel_id: hotelId, role: userRole } = session.user as any;
    const { searchParams } = new URL(req.url);
    const withinDays = Math.min(parseInt(searchParams.get('within_days') || '7'), 365);

    const effectiveHotelId = userRole === 'Super Admin'
      ? (searchParams.get('hotel_id') || hotelId)
      : hotelId;

    const occasions = await getUpcomingOccasions(effectiveHotelId, withinDays);

    return NextResponse.json({ success: true, occasions, within_days: withinDays });
  } catch (error: any) {
    console.error('[CRM Upcoming Occasions GET Error]:', error);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}
