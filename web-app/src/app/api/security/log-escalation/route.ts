import { NextResponse } from 'next/server';
import { logSecurityEvent } from '@/lib/security/audit';

// Internal API secret — this endpoint is only ever called by the middleware
const INTERNAL_SECRET = process.env.INTERNAL_API_SECRET;

export async function POST(req: Request) {
  try {
    // Require internal secret — this endpoint must never be publicly accessible
    const internalHeader = req.headers.get('x-internal-secret');
    if (!INTERNAL_SECRET || internalHeader !== INTERNAL_SECRET) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { userId, hotelId, targetHotelId, ipAddress } = await req.json();

    logSecurityEvent(
      hotelId,
      userId,
      'permission_denial',
      'high',
      ipAddress || '0.0.0.0',
      {
        reason: 'Horizontal Privilege Escalation Attempt',
        user_hotel_id: hotelId,
        requested_hotel_id: targetHotelId
      }
    );

    return NextResponse.json({ success: true });
  } catch (err: any) {
    console.error('[Log Escalation API Error]:', err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
