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

    const webhooks = await ApiPlatformService.getWebhookEndpoints(hotelId, agencyId);
    return NextResponse.json({ success: true, data: webhooks });
  } catch (error) {
    console.error('[Webhooks List Error]:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await req.json();
    const { hotel_id, agency_id, url, events, headers, retry_count, timeout_seconds } = body;

    if (!url || !events || !Array.isArray(events) || events.length === 0) {
      return NextResponse.json({ error: 'url and events (non-empty array) are required' }, { status: 400 });
    }

    const webhook = await ApiPlatformService.createWebhookEndpoint({
      hotel_id, agency_id, url, events, headers, retry_count, timeout_seconds,
    });

    return NextResponse.json({ success: true, data: webhook }, { status: 201 });
  } catch (error) {
    console.error('[Webhook Create Error]:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
