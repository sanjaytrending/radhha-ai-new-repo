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

    const incidents = await MonitoringService.getIncidents({ hotel_id: hotelId, agency_id: agencyId, status, severity, limit });
    return NextResponse.json({ success: true, data: incidents });
  } catch (error) {
    console.error('[Incidents List Error]:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await req.json();
    const { hotel_id, agency_id, region_code, title, description, severity, component, metadata } = body;

    if (!title || !severity) {
      return NextResponse.json({ error: 'title and severity are required' }, { status: 400 });
    }

    const incident = await MonitoringService.createIncident({ hotel_id, agency_id, region_code, title, description, severity, component, metadata });
    return NextResponse.json({ success: true, data: incident }, { status: 201 });
  } catch (error) {
    console.error('[Incident Create Error]:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
