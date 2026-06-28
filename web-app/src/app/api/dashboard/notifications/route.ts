import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { db } from '@/lib/db/client';

/**
 * GET /api/dashboard/notifications
 * Retrieves notifications for the authenticated user's hotel.
 * hotel_id is derived exclusively from the verified session — never from the client.
 */
export async function GET(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { hotel_id: hotelId, role: userRole } = session.user as any;

    // Super Admin can optionally filter by hotel; all others use their session hotel
    const { searchParams } = new URL(req.url);
    const targetHotelId =
      userRole === 'Super Admin'
        ? searchParams.get('hotel_id') || hotelId
        : hotelId;

    const unreadOnly = searchParams.get('unread') === 'true';
    const limit = Math.min(parseInt(searchParams.get('limit') || '30'), 100);

    const query = `
      SELECT id, hotel_id, type, message, entity_type, entity_id, metadata, read, created_at
      FROM notifications
      WHERE hotel_id = $1
        ${unreadOnly ? 'AND read = FALSE' : ''}
      ORDER BY created_at DESC
      LIMIT $2
    `;
    const result = await db.tenantQuery(targetHotelId, query, [targetHotelId, limit]);

    const unreadCount = result.rows.filter((n: any) => !n.read).length;

    return NextResponse.json({
      success: true,
      notifications: result.rows,
      unread_count: unreadCount,
    });

  } catch (error: any) {
    console.error('[GET Notifications Error]:', error);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}

/**
 * PATCH /api/dashboard/notifications
 * Marks one or all notifications as read.
 * hotel_id is verified against session — never trusted from request body.
 */
export async function PATCH(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { hotel_id: hotelId } = session.user as any;
    const body = await req.json();
    const { notification_id, mark_all_read } = body;

    if (mark_all_read) {
      await db.tenantQuery(
        hotelId,
        `UPDATE notifications SET read = TRUE WHERE hotel_id = $1 AND read = FALSE`,
        [hotelId]
      );
    } else {
      if (!notification_id) {
        return NextResponse.json({ error: 'notification_id is required.' }, { status: 400 });
      }
      // Verify notification belongs to this hotel (tenant isolation)
      await db.tenantQuery(
        hotelId,
        `UPDATE notifications SET read = TRUE WHERE id = $1 AND hotel_id = $2`,
        [notification_id, hotelId]
      );
    }

    return NextResponse.json({ success: true, message: 'Notification status updated.' });

  } catch (error: any) {
    console.error('[PATCH Notifications Error]:', error);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}
