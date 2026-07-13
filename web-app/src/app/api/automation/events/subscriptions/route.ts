import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { createSubscription, getSubscriptions, updateSubscription } from '@/lib/automation';

export async function GET(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { role, hotel_id } = session.user as any;
  const hotelId = role === 'Super Admin' ? req.nextUrl.searchParams.get('hotel_id') || hotel_id : hotel_id;
  try {
    const subs = await getSubscriptions(hotelId);
    return NextResponse.json({ success: true, subscriptions: subs });
  } catch (err: any) { return NextResponse.json({ error: err.message }, { status: 500 }); }
}

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { role, hotel_id, id: userId } = session.user as any;
  const body = await req.json();
  const hotelId = role === 'Super Admin' ? body.hotel_id || hotel_id : hotel_id;
  if (!body.name || !body.event_type || !body.destination_type) return NextResponse.json({ error: 'name, event_type, destination_type required' }, { status: 400 });
  try {
    const sub = await createSubscription({
      hotelId, name: body.name, description: body.description, eventType: body.event_type,
      eventPattern: body.event_pattern, destinationType: body.destination_type,
      destinationConfig: body.destination_config, filters: body.filters,
      retryPolicy: body.retry_policy, rateLimit: body.rate_limit, createdBy: userId,
    });
    return NextResponse.json({ success: true, subscription: sub[0] }, { status: 201 });
  } catch (err: any) { return NextResponse.json({ error: err.message }, { status: 500 }); }
}
