import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '../../auth/[...nextauth]/route';
import { db } from '@/lib/db/client';

const MANAGER_ROLES = ['Manager', 'Hotel Admin', 'Super Admin'];

export async function GET(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !session.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { hotel_id: sessionHotelId, role: userRole } = session.user as any;
    if (!MANAGER_ROLES.includes(userRole)) {
      return NextResponse.json({ error: 'Forbidden: Manager access required.' }, { status: 403 });
    }

    const { searchParams } = new URL(req.url);
    const range = searchParams.get('range') || '30d';
    const hotelId = sessionHotelId;

    // Resolve date interval based on select range parameter
    let dateInterval = '30 days';
    if (range === '7d') {
      dateInterval = '7 days';
    } else if (range === '90d') {
      dateInterval = '90 days';
    }

    const query = `
      SELECT date::text, 
             adr::double precision as adr, 
             revpar::double precision as revpar, 
             occupancy_rate::double precision as occupancy_rate, 
             total_bookings_count::integer as total_bookings_count, 
             deflection_rate::double precision as deflection_rate, 
             avg_staff_response_seconds::integer as avg_staff_response_seconds
      FROM daily_pms_metrics
      WHERE hotel_id = $1 
        AND date >= CURRENT_DATE - CAST($2 AS INTERVAL)
      ORDER BY date ASC
    `;
    const result = await db.query(query, [hotelId, dateInterval]);

    return NextResponse.json({
      success: true,
      range,
      data: result.rows,
    });

  } catch (error: any) {
    console.error('[GET Analytics Summary Error]:', error);
    return NextResponse.json(
      { error: error.message || 'Internal Server Error' },
      { status: 500 }
    );
  }
}
