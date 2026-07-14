import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { ApiPlatformService } from '@/lib/whitelabel';

export async function GET(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { searchParams } = new URL(req.url);
    const hotelId = searchParams.get('hotelId') || undefined;
    const agencyId = searchParams.get('agencyId') || undefined;

    const clients = await ApiPlatformService.getClients(hotelId, agencyId);
    return NextResponse.json({ success: true, data: clients });
  } catch (error) {
    console.error('[API Clients List Error]:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await req.json();
    const { name, type, hotelId, agencyId, scopes, permissions, rate_limit, rate_limit_interval, redirect_uris, allowed_origins, webhook_url } = body;

    if (!name || !type) {
      return NextResponse.json({ error: 'name and type are required' }, { status: 400 });
    }

    const client = await ApiPlatformService.createClient({
      hotel_id: hotelId, agency_id: agencyId, name, type, scopes, permissions,
      rate_limit, rate_limit_interval, redirect_uris, allowed_origins, webhook_url, created_by: (session.user as any)?.id,
    });

    return NextResponse.json({ success: true, data: client }, { status: 201 });
  } catch (error) {
    console.error('[API Client Create Error]:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
