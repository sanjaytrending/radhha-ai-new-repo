import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { getConversationAnalytics } from '@/lib/analytics/messaging';

const MANAGER_ROLES = ['Manager', 'Hotel Admin', 'Super Admin'];

export async function GET(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !session.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { hotel_id: sessionHotelId, role: userRole } = session.user as any;
    if (!MANAGER_ROLES.includes(userRole)) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const { searchParams } = new URL(req.url);
    const from = searchParams.get('from');
    const to = searchParams.get('to');
    const hotelId = searchParams.get('hotel_id') || sessionHotelId;

    if (!from || !to) {
      return NextResponse.json({ error: 'from and to query parameters are required' }, { status: 400 });
    }

    const data = await getConversationAnalytics(hotelId, from, to);

    return NextResponse.json({ success: true, from, to, data });
  } catch (error: any) {
    console.error('[GET Conversation Analytics Error]:', error);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}
