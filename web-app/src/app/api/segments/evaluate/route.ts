import { NextRequest, NextResponse } from 'next/server';
import { getToken } from 'next-auth/jwt';
import { autoSegmentGuests } from '@/lib/segments';

export async function POST(req: NextRequest) {
  try {
    const token = await getToken({ req, secret: process.env.NEXTAUTH_SECRET });
    if (!token) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { hotel_id: hotelId, role: userRole } = token as any;
    const body = await req.json();
    const effectiveHotelId = body.hotel_id || hotelId;

    if (!effectiveHotelId) {
      return NextResponse.json({ error: 'hotel_id is required' }, { status: 400 });
    }
    if (userRole !== 'Super Admin' && token.hotel_id !== effectiveHotelId) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const results = await autoSegmentGuests(effectiveHotelId);
    return NextResponse.json({ success: true, results });
  } catch (err: any) {
    console.error('[API /segments/evaluate] Error:', err);
    return NextResponse.json({ error: err.message || 'Internal Server Error' }, { status: 500 });
  }
}
