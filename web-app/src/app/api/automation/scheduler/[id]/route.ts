import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { getScheduledJobById, updateScheduledJob, updateJobStatus } from '@/lib/automation';

export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { role, hotel_id } = session.user as any;
  const hotelId = role === 'Super Admin' ? req.nextUrl.searchParams.get('hotel_id') || hotel_id : hotel_id;
  try {
    const job = await getScheduledJobById(hotelId, params.id);
    return NextResponse.json({ success: true, job });
  } catch (err: any) { return NextResponse.json({ error: err.message }, { status: 500 }); }
}

export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { role, hotel_id } = session.user as any;
  const body = await req.json();
  const hotelId = role === 'Super Admin' ? body.hotel_id || hotel_id : hotel_id;
  try {
    if (body.status) await updateJobStatus(hotelId, params.id, body.status);
    else await updateScheduledJob(hotelId, params.id, body);
    return NextResponse.json({ success: true });
  } catch (err: any) { return NextResponse.json({ error: err.message }, { status: 500 }); }
}
