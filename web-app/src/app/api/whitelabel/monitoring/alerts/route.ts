import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { MonitoringService } from '@/lib/whitelabel';

export async function GET(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { searchParams } = new URL(req.url);
    const hotelId = searchParams.get('hotelId') || undefined;
    const agencyId = searchParams.get('agencyId') || undefined;
    const status = searchParams.get('status') || undefined;
    const severity = searchParams.get('severity') || undefined;
    const limit = searchParams.get('limit') ? parseInt(searchParams.get('limit')!) : undefined;

    const alerts = await MonitoringService.getAlerts({ hotel_id: hotelId, agency_id: agencyId, status, severity, limit });
    return NextResponse.json({ success: true, data: alerts });
  } catch (error) {
    console.error('[Alerts List Error]:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await req.json();
    const { hotel_id, agency_id, region_code, alert_name, alert_type, severity, metric_name, metric_value, threshold_value, message, metadata } = body;

    if (!alert_name || !alert_type || !severity) {
      return NextResponse.json({ error: 'alert_name, alert_type, and severity are required' }, { status: 400 });
    }

    const alert = await MonitoringService.createAlert({ hotel_id, agency_id, region_code, alert_name, alert_type, severity, metric_name, metric_value, threshold_value, message, metadata });
    return NextResponse.json({ success: true, data: alert }, { status: 201 });
  } catch (error) {
    console.error('[Alert Create Error]:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
