import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { getAutomationStats, getAutomationAnalytics } from '@/lib/automation';

export async function GET(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { role, hotel_id } = session.user as any;
  const hotelId = role === 'Super Admin' ? req.nextUrl.searchParams.get('hotel_id') || hotel_id : hotel_id;
  const includeAnalytics = req.nextUrl.searchParams.get('analytics') === 'true';
  try {
    const stats = await getAutomationStats(hotelId);
    if (includeAnalytics) {
      const analytics = await getAutomationAnalytics(hotelId);
      return NextResponse.json({ success: true, stats, analytics });
    }
    return NextResponse.json({ success: true, stats });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
