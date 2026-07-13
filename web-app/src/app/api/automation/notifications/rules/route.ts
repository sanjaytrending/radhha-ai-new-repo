import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { createNotificationRule, getNotificationRules, updateNotificationRule, deleteNotificationRule } from '@/lib/automation';

export async function GET(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { role, hotel_id } = session.user as any;
  const hotelId = role === 'Super Admin' ? req.nextUrl.searchParams.get('hotel_id') || hotel_id : hotel_id;
  try { const rules = await getNotificationRules(hotelId); return NextResponse.json({ success: true, rules }); }
  catch (err: any) { return NextResponse.json({ error: err.message }, { status: 500 }); }
}

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { role, hotel_id, id: userId } = session.user as any;
  const body = await req.json();
  const hotelId = role === 'Super Admin' ? body.hotel_id || hotel_id : hotel_id;
  if (!body.name || !body.event_type) return NextResponse.json({ error: 'name and event_type required' }, { status: 400 });
  try {
    const rule = await createNotificationRule({
      hotelId, name: body.name, description: body.description, eventType: body.event_type,
      conditions: body.conditions, channels: body.channels || ['in_app'],
      templateId: body.template_id, priority: body.priority, rateLimit: body.rate_limit,
      quietHours: body.quiet_hours, cooldownSeconds: body.cooldown_seconds, createdBy: userId,
    });
    return NextResponse.json({ success: true, rule: rule[0] }, { status: 201 });
  } catch (err: any) { return NextResponse.json({ error: err.message }, { status: 500 }); }
}
