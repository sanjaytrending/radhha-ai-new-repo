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
    const metricName = searchParams.get('metricName') || undefined;
    const metricGroup = searchParams.get('metricGroup') || undefined;
    const periodStart = searchParams.get('periodStart') || undefined;
    const periodEnd = searchParams.get('periodEnd') || undefined;
    const limit = searchParams.get('limit') ? parseInt(searchParams.get('limit')!) : undefined;

    const metrics = await MonitoringService.getMetrics({
      hotel_id: hotelId, agency_id: agencyId, metric_name: metricName, metric_group: metricGroup,
      period: periodStart && periodEnd ? { start: periodStart, end: periodEnd } : undefined,
      limit,
    });

    return NextResponse.json({ success: true, data: metrics });
  } catch (error) {
    console.error('[Metrics Get Error]:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await req.json();

    if (Array.isArray(body)) {
      const result = await MonitoringService.recordMetricsBatch(body);
      return NextResponse.json({ success: true, data: result }, { status: 201 });
    }

    const { hotel_id, agency_id, region_code, metric_name, metric_group, metric_value, unit, tags } = body;

    if (!metric_name || !metric_group || metric_value === undefined) {
      return NextResponse.json({ error: 'metric_name, metric_group, and metric_value are required' }, { status: 400 });
    }

    await MonitoringService.recordMetric({ hotel_id, agency_id, region_code, metric_name, metric_group, metric_value, unit, tags });
    return NextResponse.json({ success: true }, { status: 201 });
  } catch (error) {
    console.error('[Metric Record Error]:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
