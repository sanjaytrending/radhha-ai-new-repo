import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { getRetryQueueItems, enqueueRetry, getRetryQueueStats } from '@/lib/queue/retry-queue';

const ADMIN_ROLES = ['Hotel Admin', 'Super Admin', 'Manager'];

export async function GET(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !session.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { hotel_id: sessionHotelId, role: userRole } = session.user as any;
    const { searchParams } = new URL(req.url);
    const hotelId = userRole === 'Super Admin'
      ? (searchParams.get('hotel_id') || sessionHotelId)
      : sessionHotelId;
    const status = searchParams.get('status') || undefined;
    const priority = searchParams.get('priority') ? parseInt(searchParams.get('priority')!, 10) : undefined;

    const [items, stats] = await Promise.all([
      getRetryQueueItems(hotelId, status, priority),
      getRetryQueueStats(hotelId),
    ]);

    return NextResponse.json({ success: true, items, stats });
  } catch (error: any) {
    console.error('[GET Retry Queue Error]:', error);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !session.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { hotel_id: sessionHotelId, role: userRole } = session.user as any;
    if (!ADMIN_ROLES.includes(userRole)) {
      return NextResponse.json({ error: 'Forbidden: Admin access required.' }, { status: 403 });
    }

    const body = await req.json();
    const hotelId = userRole === 'Super Admin'
      ? (body.hotel_id || sessionHotelId)
      : sessionHotelId;

    const { source, payload, priority, max_retries, delay_seconds } = body;

    if (!source || !payload) {
      return NextResponse.json(
        { error: 'Bad Request: Missing source or payload' },
        { status: 400 }
      );
    }

    const id = await enqueueRetry(
      hotelId,
      source,
      payload,
      priority || 5,
      max_retries || 5,
      delay_seconds || 10
    );

    return NextResponse.json({ success: true, id });
  } catch (error: any) {
    console.error('[POST Enqueue Retry Error]:', error);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}
