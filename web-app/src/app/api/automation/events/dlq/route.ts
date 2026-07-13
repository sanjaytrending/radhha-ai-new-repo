import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { getDLQItems, retryDLQItem } from '@/lib/automation';

export async function GET(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { role, hotel_id } = session.user as any;
  const hotelId = role === 'Super Admin' ? req.nextUrl.searchParams.get('hotel_id') || hotel_id : hotel_id;
  try {
    const items = await getDLQItems(hotelId);
    return NextResponse.json({ success: true, items });
  } catch (err: any) { return NextResponse.json({ error: err.message }, { status: 500 }); }
}

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { role, hotel_id } = session.user as any;
  const body = await req.json();
  const hotelId = role === 'Super Admin' ? body.hotel_id || hotel_id : hotel_id;
  if (!body.id) return NextResponse.json({ error: 'id required' }, { status: 400 });
  try {
    await retryDLQItem(hotelId, body.id);
    return NextResponse.json({ success: true, message: 'DLQ item retried' });
  } catch (err: any) { return NextResponse.json({ error: err.message }, { status: 500 }); }
}
