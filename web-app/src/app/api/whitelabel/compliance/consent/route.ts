import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { ComplianceService } from '@/lib/whitelabel';

export async function GET(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { searchParams } = new URL(req.url);
    const hotelId = searchParams.get('hotelId');
    const guestId = searchParams.get('guestId') || undefined;
    const userId = searchParams.get('userId') || undefined;

    if (!hotelId) {
      return NextResponse.json({ error: 'hotelId query parameter is required' }, { status: 400 });
    }

    const records = await ComplianceService.getConsent(hotelId, guestId, userId);
    return NextResponse.json({ success: true, data: records });
  } catch (error) {
    console.error('[Consent Get Error]:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await req.json();
    const { hotel_id, guest_id, user_id, consent_type, granted, consent_version } = body;

    if (!consent_type || granted === undefined) {
      return NextResponse.json({ error: 'consent_type and granted are required' }, { status: 400 });
    }

    const record = await ComplianceService.recordConsent({
      hotel_id, guest_id, user_id, consent_type, granted,
      ip_address: req.headers.get('x-forwarded-for') || req.headers.get('x-real-ip') || undefined,
      user_agent: req.headers.get('user-agent') || undefined, consent_version,
    });

    return NextResponse.json({ success: true, data: record }, { status: 201 });
  } catch (error) {
    console.error('[Consent Record Error]:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
