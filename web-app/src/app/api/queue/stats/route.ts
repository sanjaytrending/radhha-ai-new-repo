import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { getDeadLetterStats } from '@/lib/queue/dead-letter-queue';
import { getRetryQueueStats } from '@/lib/queue/retry-queue';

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

    const [deadLetterStats, retryQueueStats] = await Promise.all([
      getDeadLetterStats(hotelId),
      getRetryQueueStats(hotelId),
    ]);

    return NextResponse.json({
      success: true,
      stats: {
        dead_letter_queue: deadLetterStats,
        retry_queue: retryQueueStats,
      },
    });
  } catch (error: any) {
    console.error('[GET Queue Stats Error]:', error);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}
