import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { db } from '@/lib/db/client';
import { sendBalanceReminder } from '@/lib/payments/notifications';

export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { hotel_id: sessionHotelId, role: userRole } = session.user as any;
    const body = await req.json();
    const { booking_id, conversation_id, guest_phone } = body;

    if (!booking_id || !conversation_id || !guest_phone) {
      return NextResponse.json(
        { error: 'booking_id, conversation_id, and guest_phone are required.' },
        { status: 400 }
      );
    }

    const bookingRes = await db.tenantQuery(
      sessionHotelId,
      `SELECT b.id, b.hotel_id, b.booking_reference, b.total_amount,
              COALESCE((
                SELECT SUM(p.amount) FROM payments p
                WHERE p.booking_id = b.id AND p.status = 'captured'
              ), 0) as amount_paid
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

    const totalAmount = parseFloat(booking.total_amount);
    const amountPaid = parseFloat(booking.amount_paid);
    const balanceAmount = Math.max(0, totalAmount - amountPaid);

    if (balanceAmount <= 0) {
      return NextResponse.json(
        { error: 'No outstanding balance for this booking.' },
        { status: 400 }
      );
    }

    await sendBalanceReminder(
      sessionHotelId,
      conversation_id,
      guest_phone,
      booking.booking_reference,
      balanceAmount
    );

    return NextResponse.json({
      success: true,
      message: 'Balance reminder sent via WhatsApp.',
      booking_reference: booking.booking_reference,
      balance_amount: balanceAmount,
    });
  } catch (error: any) {
    console.error('[POST /payments/balance-reminder Error]:', error);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}
