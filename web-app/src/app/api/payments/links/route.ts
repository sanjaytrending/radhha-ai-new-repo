import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { db } from '@/lib/db/client';
import { createPaymentLink, listPaymentLinks } from '@/lib/payments/links';

export async function GET(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { hotel_id: sessionHotelId } = session.user as any;
    const url = new URL(req.url);
    const status = url.searchParams.get('status') || undefined;
    const purpose = url.searchParams.get('purpose') || undefined;
    const bookingId = url.searchParams.get('booking_id') || undefined;
    const limit = url.searchParams.get('limit') ? parseInt(url.searchParams.get('limit')!, 10) : undefined;
    const offset = url.searchParams.get('offset') ? parseInt(url.searchParams.get('offset')!, 10) : undefined;

    const links = await listPaymentLinks(sessionHotelId, { status, purpose, bookingId, limit, offset });
    return NextResponse.json({ success: true, links });
  } catch (error: any) {
    console.error('[GET /payments/links Error]:', error);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { hotel_id: sessionHotelId, role: userRole } = session.user as any;
    const body = await req.json();
    const { booking_id, amount, purpose, conversation_id, expires_in_hours } = body;

    if (!booking_id || !amount || !purpose) {
      return NextResponse.json(
        { error: 'booking_id, amount, and purpose are required.' },
        { status: 400 }
      );
    }

    const validPurposes = ['deposit', 'full_payment', 'balance', 'refund', 'other'];
    if (!validPurposes.includes(purpose)) {
      return NextResponse.json(
        { error: `purpose must be one of: ${validPurposes.join(', ')}` },
        { status: 400 }
      );
    }

    const bookingRes = await db.tenantQuery(
      sessionHotelId,
      `SELECT b.id, b.hotel_id, b.guest_id
       FROM bookings b
       WHERE b.id = $1`,
      [booking_id]
    );

    if (bookingRes.rowCount === 0) {
      return NextResponse.json({ error: 'Booking not found.' }, { status: 404 });
    }

    const booking = bookingRes.rows[0];

    if (userRole !== 'Super Admin' && booking.hotel_id !== sessionHotelId) {
      return NextResponse.json({ error: 'Forbidden: Cross-tenant access denied.' }, { status: 403 });
    }

    const link = await createPaymentLink(
      sessionHotelId,
      booking_id,
      booking.guest_id,
      conversation_id || null,
      amount,
      purpose,
      expires_in_hours || 48
    );

    return NextResponse.json({ success: true, link }, { status: 201 });
  } catch (error: any) {
    console.error('[POST /payments/links Error]:', error);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}
