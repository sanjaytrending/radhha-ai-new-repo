import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '../../auth/[...nextauth]/route';
import { logSecurityEvent } from '@/lib/security/audit';

// Internal API secret — allows middleware and background workers to call this endpoint
const INTERNAL_SECRET = process.env.INTERNAL_API_SECRET;

export async function POST(req: Request) {
  try {
    // Allow internal calls from middleware via shared secret header
    const internalHeader = req.headers.get('x-internal-secret');
    const isInternalCall = INTERNAL_SECRET && internalHeader === INTERNAL_SECRET;

    if (!isInternalCall) {
      // Require authenticated session for all external callers
      const session = await getServerSession(authOptions);
      if (!session || !session.user) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
      }
    }

    const { hotelId, userId, eventType, severity, ipAddress, details } = await req.json();

    logSecurityEvent(
      hotelId || null,
      userId || null,
      eventType,
      severity,
      ipAddress || '0.0.0.0',
      details || {}
    );

    return NextResponse.json({ success: true });
  } catch (err: any) {
    console.error('[Log Security Event API Error]:', err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
