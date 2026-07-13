import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { publishEvent, getEvents } from '@/lib/automation';

export async function GET(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { role, hotel_id } = session.user as any;
  const hotelId = role === 'Super Admin' ? req.nextUrl.searchParams.get('hotel_id') || hotel_id : hotel_id;
  const eventType = req.nextUrl.searchParams.get('event_type') || undefined;
  const limit = Number(req.nextUrl.searchParams.get('limit')) || 100;
  try {
    const events = await getEvents(hotelId, { eventType, limit });
    return NextResponse.json({ success: true, events });
  } catch (err: any) { return NextResponse.json({ error: err.message }, { status: 500 }); }
}

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { role, hotel_id } = session.user as any;
  const body = await req.json();
  const hotelId = role === 'Super Admin' ? body.hotel_id || hotel_id : hotel_id;
  if (!body.event_type || !body.source) return NextResponse.json({ error: 'event_type and source required' }, { status: 400 });
  try {
    const eventId = await publishEvent({
      hotelId, eventType: body.event_type, source: body.source,
      payload: body.payload || {}, metadata: body.metadata,
      correlationId: body.correlation_id, causationId: body.causation_id,
      priority: body.priority,
    });
    return NextResponse.json({ success: true, event_id: eventId }, { status: 201 });
  } catch (err: any) { return NextResponse.json({ error: err.message }, { status: 500 }); }
}
