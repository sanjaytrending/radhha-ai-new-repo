import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { ComplianceService } from '@/lib/whitelabel';

export async function GET(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { searchParams } = new URL(req.url);
    const hotelId = searchParams.get('hotelId') || undefined;
    const agencyId = searchParams.get('agencyId') || undefined;
    const status = searchParams.get('status') || undefined;

    const requests = await ComplianceService.getPrivacyRequests(hotelId, agencyId, status);
    return NextResponse.json({ success: true, data: requests });
  } catch (error) {
    console.error('[Privacy Requests List Error]:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await req.json();
    const { hotel_id, agency_id, guest_id, user_id, request_type, details } = body;

    if (!request_type) {
      return NextResponse.json({ error: 'request_type is required' }, { status: 400 });
    }

    const request = await ComplianceService.createPrivacyRequest({ hotel_id, agency_id, guest_id, user_id, request_type, details });
    return NextResponse.json({ success: true, data: request }, { status: 201 });
  } catch (error) {
    console.error('[Privacy Request Create Error]:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
