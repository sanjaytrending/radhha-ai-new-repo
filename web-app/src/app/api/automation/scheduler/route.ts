import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { createScheduledJob, getScheduledJobs, updateScheduledJob } from '@/lib/automation';

export async function GET(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { role, hotel_id } = session.user as any;
  const hotelId = role === 'Super Admin' ? req.nextUrl.searchParams.get('hotel_id') || hotel_id : hotel_id;
  const status = req.nextUrl.searchParams.get('status') || undefined;
  const jobType = req.nextUrl.searchParams.get('job_type') || undefined;
  try {
    const jobs = await getScheduledJobs(hotelId, { status, jobType });
    return NextResponse.json({ success: true, jobs });
  } catch (err: any) { return NextResponse.json({ error: err.message }, { status: 500 }); }
}

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { role, hotel_id, id: userId } = session.user as any;
  const body = await req.json();
  const hotelId = role === 'Super Admin' ? body.hotel_id || hotel_id : hotel_id;
  if (!body.name || !body.job_type) return NextResponse.json({ error: 'name and job_type required' }, { status: 400 });
  try {
    const job = await createScheduledJob({
      hotelId, name: body.name, description: body.description, jobType: body.job_type,
      priority: body.priority, cronExpression: body.cron_expression,
      recurringInterval: body.recurring_interval, timezone: body.timezone,
      startAt: body.start_at, endAt: body.end_at, maxRuns: body.max_runs,
      maxRetries: body.max_retries, retryDelaySeconds: body.retry_delay_seconds,
      payload: body.payload, config: body.config, tags: body.tags, createdBy: userId,
    });
    return NextResponse.json({ success: true, job }, { status: 201 });
  } catch (err: any) { return NextResponse.json({ error: err.message }, { status: 500 }); }
}
