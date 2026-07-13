import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { createNotificationTemplate, getNotificationTemplates } from '@/lib/automation';

export async function GET(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { role, hotel_id } = session.user as any;
  const hotelId = role === 'Super Admin' ? req.nextUrl.searchParams.get('hotel_id') || hotel_id : hotel_id;
  const channel = req.nextUrl.searchParams.get('channel') as any || undefined;
  try { const templates = await getNotificationTemplates(hotelId, channel); return NextResponse.json({ success: true, templates }); }
  catch (err: any) { return NextResponse.json({ error: err.message }, { status: 500 }); }
}

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { role, hotel_id, id: userId } = session.user as any;
  const body = await req.json();
  const hotelId = role === 'Super Admin' ? body.hotel_id || hotel_id : hotel_id;
  if (!body.name || !body.channel || !body.body_template) return NextResponse.json({ error: 'name, channel, body_template required' }, { status: 400 });
  try {
    const template = await createNotificationTemplate({
      hotelId, name: body.name, description: body.description, channel: body.channel,
      subject: body.subject, bodyTemplate: body.body_template, variables: body.variables,
      mimeType: body.mime_type, createdBy: userId,
    });
    return NextResponse.json({ success: true, template: template[0] }, { status: 201 });
  } catch (err: any) { return NextResponse.json({ error: err.message }, { status: 500 }); }
}
