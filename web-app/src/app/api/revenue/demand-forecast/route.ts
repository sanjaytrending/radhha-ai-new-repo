import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { predictDemand, forecastDemandRange, addDemandFactor } from '@/lib/revenue';

export async function GET(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    const hotelId = (session.user as any).hotel_id;
    if (!hotelId) return NextResponse.json({ success: false, error: 'No hotel' }, { status: 400 });

    const days = parseInt(req.nextUrl.searchParams.get('days') || '30');
    const date = req.nextUrl.searchParams.get('date');

    if (date) {
      const result = await predictDemand(hotelId, date);
      return NextResponse.json({ success: true, data: result });
    }

    const result = await forecastDemandRange(hotelId, days);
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
    if (body.action === 'add-factor') {
      const result = await addDemandFactor(hotelId, body);
      return NextResponse.json({ success: true, data: result });
    }

    return NextResponse.json({ success: false, error: 'Invalid action' }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
