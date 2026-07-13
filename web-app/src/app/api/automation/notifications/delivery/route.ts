import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { getDeliveryLog, sendNotification } from '@/lib/automation';

export async function GET(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { role, hotel_id } = session.user as any;
  const hotelId = role === 'Super Admin' ? req.nextUrl.searchParams.get('hotel_id') || hotel_id : hotel_id;
  const status = req.nextUrl.searchParams.get('status') || undefined;
  const channel = req.nextUrl.searchParams.get('channel') || undefined;
  const limit = Number(req.nextUrl.searchParams.get('limit')) || 100;
  try { const logs = await getDeliveryLog(hotelId, { status, channel, limit }); return NextResponse.json({ success: true, logs }); }
  catch (err: any) { return NextResponse.json({ error: err.message }, { status: 500 }); }
}

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { role, hotel_id } = session.user as any;
  const body = await req.json();
  const hotelId = role === 'Super Admin' ? body.hotel_id || hotel_id : hotel_id;
  if (!body.channel || !body.recipient || !body.body) return NextResponse.json({ error: 'channel, recipient, body required' }, { status: 400 });
  try {
    const deliveryId = await sendNotification({
      hotelId, ruleId: body.rule_id, templateId: body.template_id,
      channel: body.channel, recipient: body.recipient,
      subject: body.subject, body: body.body, metadata: body.metadata,
    });
    return NextResponse.json({ success: true, delivery_id: deliveryId }, { status: 201 });
  } catch (err: any) { return NextResponse.json({ error: err.message }, { status: 500 }); }
}
