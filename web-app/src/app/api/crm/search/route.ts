import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { searchGuestsWithCRM } from '@/lib/crm';

export async function GET(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !session.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { hotel_id: hotelId, role: userRole } = session.user as any;
    const { searchParams } = new URL(req.url);
    const q = searchParams.get('q') || '';

    if (!q.trim()) {
      return NextResponse.json({ error: 'Search query (q) is required' }, { status: 400 });
    }

    const effectiveHotelId = userRole === 'Super Admin'
      ? (searchParams.get('hotel_id') || hotelId)
      : hotelId;

    const guests = await searchGuestsWithCRM(effectiveHotelId, q.trim());

    return NextResponse.json({ success: true, guests, total: guests.length });
  } catch (error: any) {
    console.error('[CRM Search GET Error]:', error);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}
