import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '../../auth/[...nextauth]/route';
import { db } from '@/lib/db/client';

export async function GET(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !session.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { role: userRole, hotel_id: userHotelId } = session.user as any;

    // Only Admins and above can view audit logs
    if (!['Hotel Admin', 'Super Admin'].includes(userRole)) {
      return NextResponse.json({ error: 'Forbidden: Admin access required.' }, { status: 403 });
    }

    // Super Admin can optionally filter by hotel; otherwise use session hotel
    const { searchParams } = new URL(req.url);
    const hotelId = userRole === 'Super Admin'
      ? (searchParams.get('hotel_id') || userHotelId)
      : userHotelId;

    const query = `
      SELECT al.id, al.user_id, al.action, al.entity_type, al.entity_id, al.metadata, al.timestamp, u.email as user_email
      FROM audit_logs al
      LEFT JOIN users u ON al.user_id = u.id
      WHERE al.hotel_id = $1
      ORDER BY al.timestamp DESC
      LIMIT 50
    `;
    const result = await db.query(query, [hotelId]);

    return NextResponse.json({
      success: true,
      audit_logs: result.rows,
    });

  } catch (error: any) {
    console.error('[GET Audit Logs Error]:', error);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}
