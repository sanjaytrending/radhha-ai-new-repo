import { NextRequest, NextResponse } from 'next/server';
import { getToken } from 'next-auth/jwt';
import { db } from '@/lib/db/client';
import {
  sendBookingConfirmation,
  schedulePreArrival,
  sendCheckoutReminder,
  sendPostCheckout,
  handleGuestRequest,
} from '@/lib/journey';

export async function POST(req: NextRequest) {
  try {
    const token = await getToken({ req, secret: process.env.NEXTAUTH_SECRET });
    if (!token) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json();
    const { action, hotel_id, booking_id, conversation_id, guest_id, request_type, description, ...extra } = body;

    const hotelId = hotel_id || (token as any).hotel_id;
    if (!hotelId) {
      return NextResponse.json({ error: 'hotel_id is required' }, { status: 400 });
    }

    if ((token as any).role !== 'Super Admin' && (token as any).hotel_id !== hotelId) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    switch (action) {
      case 'booking-confirmation': {
        if (!booking_id) {
          return NextResponse.json({ error: 'booking_id is required' }, { status: 400 });
        }
        const result = await sendBookingConfirmation(hotelId, booking_id, conversation_id);
        return NextResponse.json(result);
      }

      case 'schedule-pre-arrival': {
        if (!booking_id) {
          return NextResponse.json({ error: 'booking_id is required' }, { status: 400 });
        }
        await schedulePreArrival(hotelId, booking_id);
        return NextResponse.json({ success: true });
      }

      case 'housekeeping': {
        if (!request_type || !description) {
          return NextResponse.json({ error: 'request_type and description are required' }, { status: 400 });
        }
        if (!conversation_id || !guest_id) {
          return NextResponse.json({ error: 'conversation_id and guest_id are required' }, { status: 400 });
        }
        const result = await handleGuestRequest(hotelId, conversation_id, guest_id, 'housekeeping', description, extra);
        return NextResponse.json(result);
      }

      case 'maintenance': {
        if (!request_type || !description) {
          return NextResponse.json({ error: 'request_type and description are required' }, { status: 400 });
        }
        if (!conversation_id || !guest_id) {
          return NextResponse.json({ error: 'conversation_id and guest_id are required' }, { status: 400 });
        }
        const result = await handleGuestRequest(hotelId, conversation_id, guest_id, 'maintenance', description, extra);
        return NextResponse.json(result);
      }

      case 'restaurant': {
        if (!conversation_id || !guest_id || !extra.date || !extra.time) {
          return NextResponse.json({ error: 'conversation_id, guest_id, date, and time are required' }, { status: 400 });
        }
        const restResult = await handleGuestRequest(hotelId, conversation_id, guest_id, 'restaurant', description || 'Restaurant booking', extra);
        return NextResponse.json(restResult);
      }

      case 'spa': {
        if (!conversation_id || !guest_id || !extra.treatment_type || !extra.date || !extra.time) {
          return NextResponse.json({ error: 'conversation_id, guest_id, treatment_type, date, and time are required' }, { status: 400 });
        }
        const spaResult = await handleGuestRequest(hotelId, conversation_id, guest_id, 'spa', description || 'Spa booking', extra);
        return NextResponse.json(spaResult);
      }

      case 'checkout-reminder': {
        if (!booking_id) {
          return NextResponse.json({ error: 'booking_id is required' }, { status: 400 });
        }
        await sendCheckoutReminder(hotelId, booking_id, conversation_id);
        return NextResponse.json({ success: true });
      }

      case 'post-checkout': {
        if (!booking_id || !guest_id) {
          return NextResponse.json({ error: 'booking_id and guest_id are required' }, { status: 400 });
        }
        await sendPostCheckout(hotelId, booking_id, conversation_id, guest_id);
        return NextResponse.json({ success: true });
      }

      default:
        return NextResponse.json({ error: `Unknown action: ${action}` }, { status: 400 });
    }
  } catch (error: any) {
    console.error('[Journey API Error]:', error);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}

export async function GET(req: NextRequest) {
  try {
    const token = await getToken({ req, secret: process.env.NEXTAUTH_SECRET });
    if (!token) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const hotelId = searchParams.get('hotel_id') || (token as any).hotel_id;

    if (!hotelId) {
      return NextResponse.json({ error: 'hotel_id is required' }, { status: 400 });
    }

    if ((token as any).role !== 'Super Admin' && (token as any).hotel_id !== hotelId) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const type = searchParams.get('type') || 'all';
    const status = searchParams.get('status') || '';

    let results: any = {};

    if (type === 'all' || type === 'housekeeping') {
      const statusFilter = status ? `AND status = $2` : '';
      const params: any[] = [hotelId];
      if (status) params.push(status);

      const hkQuery = `
        SELECT id, room_id, guest_id, task_type, priority, status, assigned_to, notes, guest_notified,
               requested_at, completed_at, created_at
        FROM housekeeping_tasks
        WHERE hotel_id = $1 ${statusFilter}
        ORDER BY created_at DESC
        LIMIT 50
      `;
      const hkRes = await db.tenantQuery(hotelId, hkQuery, params);
      results.housekeeping = hkRes.rows;
    }

    if (type === 'all' || type === 'maintenance') {
      const statusFilter = status ? `AND status = $2` : '';
      const params: any[] = [hotelId];
      if (status) params.push(status);

      const mtQuery = `
        SELECT id, guest_id, room_id, title, description, category, priority, status, assigned_to,
               resolution_notes, guest_notified, created_at, resolved_at
        FROM maintenance_tickets
        WHERE hotel_id = $1 ${statusFilter}
        ORDER BY
          CASE priority
            WHEN 'urgent' THEN 1
            WHEN 'high' THEN 2
            WHEN 'medium' THEN 3
            WHEN 'low' THEN 4
          END,
          created_at DESC
        LIMIT 50
      `;
      const mtRes = await db.tenantQuery(hotelId, mtQuery, params);
      results.maintenance = mtRes.rows;
    }

    return NextResponse.json({ ...results, success: true });
  } catch (error: any) {
    console.error('[Journey GET Error]:', error);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}
