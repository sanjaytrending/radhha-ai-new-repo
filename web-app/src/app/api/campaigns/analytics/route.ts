import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { getCampaignAggregatedAnalytics } from '@/lib/campaigns';

export async function GET() {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !session.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { hotel_id: hotelId } = session.user as any;

    const analytics = await getCampaignAggregatedAnalytics(hotelId);

    return NextResponse.json({ success: true, analytics });
  } catch (error: any) {
    console.error('[GET Campaign Analytics Error]:', error);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}
