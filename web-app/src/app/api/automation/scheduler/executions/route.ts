import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { getJobExecutions } from '@/lib/automation';

export async function GET(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { role, hotel_id } = session.user as any;
  const hotelId = role === 'Super Admin' ? req.nextUrl.searchParams.get('hotel_id') || hotel_id : hotel_id;
  const jobId = req.nextUrl.searchParams.get('job_id');
  const limit = Number(req.nextUrl.searchParams.get('limit')) || 50;
  if (!jobId) return NextResponse.json({ error: 'job_id is required' }, { status: 400 });
  try {
    const executions = await getJobExecutions(hotelId, jobId, limit);
    return NextResponse.json({ success: true, executions });
  } catch (err: any) { return NextResponse.json({ error: err.message }, { status: 500 }); }
}
