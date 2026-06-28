import { NextResponse } from 'next/server';
import { db } from '@/lib/db/client';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !session.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { hotel_id: sessionHotelId, role: userRole } = session.user as any;
    const { id } = await params;
    
    // Validate UUID format to prevent database query errors on malformed parameters (e.g. 'undefined')
    const uuidRegex = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;
    if (!id || !uuidRegex.test(id)) {
      return NextResponse.json({ error: 'Invalid guest ID format.' }, { status: 400 });
    }
    
    const { searchParams } = new URL(req.url);
    const hotelId = userRole === 'Super Admin'
      ? (searchParams.get('hotel_id') || sessionHotelId)
      : sessionHotelId;

    if (!hotelId) {
      return NextResponse.json({ error: 'hotel_id is required' }, { status: 400 });
    }

    // 1. Fetch Guest CRM details
    const guestRes = await db.tenantQuery(
      hotelId,
      'SELECT id, name, email, phone, created_at FROM guests WHERE id = $1 AND hotel_id = $2',
      [id, hotelId]
    );

    if (guestRes.rowCount === 0) {
      return NextResponse.json({ error: 'Guest not found.' }, { status: 404 });
    }
    const guest = guestRes.rows[0];

    // 2. Fetch Bookings for guest
    const bookingsQuery = `
      SELECT id, booking_reference, check_in, check_out, status, total_amount, created_at
      FROM bookings
      WHERE guest_id = $1 AND hotel_id = $2
      ORDER BY created_at DESC
    `;
    const bookingsRes = await db.tenantQuery(hotelId, bookingsQuery, [id, hotelId]);

    // 3. Fetch active conversations and platform info
    const conversationsQuery = `
      SELECT id, platform, status, responder_mode, created_at, updated_at
      FROM conversations
      WHERE guest_id = $1 AND hotel_id = $2
      ORDER BY created_at DESC
    `;
    const convRes = await db.tenantQuery(hotelId, conversationsQuery, [id, hotelId]);

    // 4. Aggregate events into a chronological timeline array
    const timelineEvents: any[] = [];

    // Add Guest Created Event
    timelineEvents.push({
      event_type: 'guest_created',
      title: 'Guest Registered',
      description: `Guest profile registered under email: ${guest.email || 'None'}`,
      timestamp: guest.created_at,
    });

    // Add Bookings Events
    bookingsRes.rows.forEach((b: any) => {
      timelineEvents.push({
        event_type: 'booking_created',
        title: `Reservation Created: ${b.booking_reference}`,
        description: `Reserved room from ${b.check_in} to ${b.check_out}. Amount: $${b.total_amount}. Status: ${b.status}`,
        timestamp: b.created_at,
        metadata: { booking_id: b.id },
      });
    });

    // Add Conversation Events
    convRes.rows.forEach((c: any) => {
      timelineEvents.push({
        event_type: 'conversation_started',
        title: `Chat Started (${c.platform})`,
        description: `Initiated conversation. Responder mode: ${c.responder_mode.toUpperCase()}. State: ${c.status}`,
        timestamp: c.created_at,
        metadata: { conversation_id: c.id },
      });
    });

    // Sort timeline events chronologically (newest first)
    timelineEvents.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

    return NextResponse.json({
      success: true,
      guest,
      timeline: timelineEvents,
    });

  } catch (error: any) {
    console.error('[GET Guest Timeline Error]:', error);
    return NextResponse.json(
      { error: error.message || 'Internal Server Error' },
      { status: 500 }
    );
  }
}
