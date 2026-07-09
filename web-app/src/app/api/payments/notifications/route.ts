import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { db } from '@/lib/db/client';
import {
  sendPaymentRequest,
  sendPaymentConfirmation,
  sendRefundNotification,
} from '@/lib/payments/notifications';

export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { hotel_id: sessionHotelId, role: userRole } = session.user as any;
    const body = await req.json();
    const {
      type,
      booking_id,
      conversation_id,
      guest_phone,
      amount,
      purpose,
      link_url,
      transaction_id,
    } = body;

    if (!type || !conversation_id || !guest_phone) {
      return NextResponse.json(
        { error: 'type, conversation_id, and guest_phone are required.' },
        { status: 400 }
      );
    }

    const validTypes = ['payment_request', 'payment_confirmation', 'refund_notification'];
    if (!validTypes.includes(type)) {
      return NextResponse.json(
        { error: `type must be one of: ${validTypes.join(', ')}` },
        { status: 400 }
      );
    }

    let bookingRef = '';

    if (booking_id) {
      const bookingRes = await db.tenantQuery(
        sessionHotelId,
        `SELECT id, hotel_id, booking_reference FROM bookings WHERE id = $1`,
        [booking_id]
      );

      if (bookingRes.rowCount === 0) {
        return NextResponse.json({ error: 'Booking not found.' }, { status: 404 });
      }

      const booking = bookingRes.rows[0];

      if (userRole !== 'Super Admin' && booking.hotel_id !== sessionHotelId) {
        return NextResponse.json({ error: 'Forbidden: Cross-tenant access denied.' }, { status: 403 });
      }

      bookingRef = booking.booking_reference;
    }

    switch (type) {
      case 'payment_request':
        if (!amount || !link_url) {
          return NextResponse.json(
            { error: 'amount and link_url are required for payment_request.' },
            { status: 400 }
          );
        }

        await sendPaymentRequest(
          sessionHotelId,
          conversation_id,
          guest_phone,
          amount,
          purpose || 'other',
          link_url
        );

        return NextResponse.json({
          success: true,
          message: 'Payment request sent via WhatsApp.',
        });

      case 'payment_confirmation':
        if (!amount || !transaction_id) {
          return NextResponse.json(
            { error: 'amount and transaction_id are required for payment_confirmation.' },
            { status: 400 }
          );
        }

        await sendPaymentConfirmation(
          sessionHotelId,
          conversation_id,
          guest_phone,
          bookingRef,
          amount,
          transaction_id
        );

        return NextResponse.json({
          success: true,
          message: 'Payment confirmation sent via WhatsApp.',
        });

      case 'refund_notification':
        if (!amount) {
          return NextResponse.json(
            { error: 'amount is required for refund_notification.' },
            { status: 400 }
          );
        }

        await sendRefundNotification(
          sessionHotelId,
          conversation_id,
          guest_phone,
          bookingRef,
          amount
        );

        return NextResponse.json({
          success: true,
          message: 'Refund notification sent via WhatsApp.',
        });

      default:
        return NextResponse.json({ error: 'Invalid notification type.' }, { status: 400 });
    }
  } catch (error: any) {
    console.error('[POST /payments/notifications Error]:', error);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}
