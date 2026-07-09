import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { db } from '@/lib/db/client';
import { generateInvoice, sendInvoiceOnWhatsApp } from '@/lib/payments/invoices';

export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { hotel_id: sessionHotelId, role: userRole } = session.user as any;
    const body = await req.json();
    const { booking_id, send_whatsapp, conversation_id, guest_phone } = body;

    if (!booking_id) {
      return NextResponse.json({ error: 'booking_id is required.' }, { status: 400 });
    }

    const bookingRes = await db.tenantQuery(
      sessionHotelId,
      `SELECT b.id, b.hotel_id FROM bookings b WHERE b.id = $1`,
      [booking_id]
    );

    if (bookingRes.rowCount === 0) {
      return NextResponse.json({ error: 'Booking not found.' }, { status: 404 });
    }

    const booking = bookingRes.rows[0];

    if (userRole !== 'Super Admin' && booking.hotel_id !== sessionHotelId) {
      return NextResponse.json({ error: 'Forbidden: Cross-tenant access denied.' }, { status: 403 });
    }

    if (send_whatsapp) {
      if (!conversation_id || !guest_phone) {
        return NextResponse.json(
          { error: 'conversation_id and guest_phone are required when send_whatsapp is true.' },
          { status: 400 }
        );
      }

      const result = await sendInvoiceOnWhatsApp(
        sessionHotelId,
        conversation_id,
        guest_phone,
        booking_id
      );

      return NextResponse.json({
        success: true,
        message: 'Invoice generated and sent via WhatsApp.',
        invoice: result.invoice,
      });
    }

    const invoice = await generateInvoice(sessionHotelId, booking_id);

    return NextResponse.json({
      success: true,
      invoice: {
        ...invoice,
        htmlContent: undefined,
      },
      htmlContent: invoice.htmlContent,
    });
  } catch (error: any) {
    console.error('[POST /payments/invoices Error]:', error);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}
