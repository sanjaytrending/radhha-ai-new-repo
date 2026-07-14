import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { generateReport, scheduleReport, getScheduledReports, deleteScheduledReport, getReportHistory } from '@/lib/revenue';

export async function GET(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    const hotelId = (session.user as any).hotel_id;
    if (!hotelId) return NextResponse.json({ success: false, error: 'No hotel' }, { status: 400 });

    const type = req.nextUrl.searchParams.get('type');

    if (type === 'history') {
      const limit = parseInt(req.nextUrl.searchParams.get('limit') || '20');
      const history = await getReportHistory(hotelId, limit);
      return NextResponse.json({ success: true, data: history });
    }

    if (type === 'scheduled') {
      const schedules = await getScheduledReports(hotelId);
      return NextResponse.json({ success: true, data: schedules });
    }

    return NextResponse.json({ success: false, error: 'Invalid type' }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    const hotelId = (session.user as any).hotel_id;
    if (!hotelId) return NextResponse.json({ success: false, error: 'No hotel' }, { status: 400 });

    const body = await req.json();
    const userId = (session.user as any).id;

    if (body.action === 'generate') {
      const startDate = body.startDate || new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10);
      const endDate = body.endDate || new Date().toISOString().slice(0, 10);
      const result = await generateReport(hotelId, body.reportType, body.format || 'csv', startDate, endDate, userId);
      return NextResponse.json(result);
    }

    if (body.action === 'schedule') {
      const result = await scheduleReport(hotelId, userId, body);
      return NextResponse.json({ success: true, data: result });
    }

    if (body.action === 'delete-schedule' && body.scheduleId) {
      const result = await deleteScheduledReport(body.scheduleId, hotelId);
      return NextResponse.json(result);
    }

    return NextResponse.json({ success: false, error: 'Invalid action' }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
