import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { db } from '@/lib/db/client';

export async function GET(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !session.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { role: userRole, hotel_id: userHotelId } = session.user as any;

    // Only Admins and above can view email logs
    if (!['Hotel Admin', 'Super Admin'].includes(userRole)) {
      return NextResponse.json({ error: 'Forbidden: Admin access required.' }, { status: 403 });
    }

    // Super Admin can optionally filter by hotel; otherwise use session hotel
    const { searchParams } = new URL(req.url);
    const hotelId = userRole === 'Super Admin'
      ? (searchParams.get('hotel_id') || userHotelId)
      : userHotelId;

    if (!hotelId) {
      return NextResponse.json({ error: 'hotel_id is required' }, { status: 400 });
    }

    const query = `
      SELECT id, send_status, provider, recipient, subject, error, timestamp
      FROM email_logs
      WHERE hotel_id = $1
      ORDER BY timestamp DESC
      LIMIT 50
    `;
    const result = await db.tenantQuery(hotelId, query, [hotelId]);

    return NextResponse.json({
      success: true,
      email_logs: result.rows,
    });

  } catch (error: any) {
    console.error('[GET Email Logs Error]:', error);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}
