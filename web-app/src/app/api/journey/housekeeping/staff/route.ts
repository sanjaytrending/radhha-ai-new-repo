import { NextRequest, NextResponse } from 'next/server';
import { getToken } from 'next-auth/jwt';
import { db } from '@/lib/db/client';

export async function GET(req: NextRequest) {
  try {
    const token = await getToken({ req, secret: process.env.NEXTAUTH_SECRET });
    if (!token) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { searchParams } = new URL(req.url);
    const hotelId = searchParams.get('hotel_id') || (token as any).hotel_id;
    if (!hotelId) return NextResponse.json({ error: 'hotel_id is required' }, { status: 400 });
    if ((token as any).role !== 'Super Admin' && (token as any).hotel_id !== hotelId) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const result = await db.tenantQuery(
      hotelId,
      `SELECT s.id, COALESCE(u.name, u.email) AS name, u.role
       FROM staff s
       JOIN users u ON u.id = s.user_id
       WHERE s.hotel_id = $1
       ORDER BY u.role, u.email`,
      [hotelId]
    );

    return NextResponse.json({ success: true, staff: result.rows });
  } catch (error: any) {
    console.error('[Journey Housekeeping Staff GET Error]:', error);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}
