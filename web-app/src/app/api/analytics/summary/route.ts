import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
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
             avg_staff_response_seconds::integer as avg_staff_response_seconds,
             guest_satisfaction::double precision as guest_satisfaction
      FROM daily_pms_metrics
      WHERE hotel_id = $1 
        AND date >= CURRENT_DATE - CAST($2 AS INTERVAL)
      ORDER BY date ASC
    `;
    const result = await db.tenantQuery(hotelId, query, [hotelId, dateInterval]);

    const staffQuery = `
      SELECT u.email as email, u.role, 
             COALESCE(SUM(m.conversations_handled), 0)::integer as handled, 
             COALESCE(SUM(m.takeovers_count), 0)::integer as takeovers, 
             COALESCE(AVG(m.avg_response_seconds), 0)::integer as speed
      FROM users u
      LEFT JOIN daily_staff_metrics m ON u.id = m.staff_id 
        AND m.date >= CURRENT_DATE - CAST($2 AS INTERVAL)
      WHERE u.hotel_id = $1 AND u.role != 'Super Admin'
      GROUP BY u.id, u.email, u.role
    `;
    const staffResult = await db.tenantQuery(hotelId, staffQuery, [hotelId, dateInterval]);

    const formattedStaff = staffResult.rows.map((row: any) => {
      const parts = row.email.split('@')[0].split(/[\._-]/);
      const name = parts.map((part: string) => part.charAt(0).toUpperCase() + part.slice(1)).join(' ');
      return {
        name,
        role: row.role,
        handled: row.handled,
        takeovers: row.takeovers,
        speed: row.speed
      };
    });

    return NextResponse.json({
      success: true,
      range,
      data: result.rows,
      staff: formattedStaff,
    });

  } catch (error: any) {
    console.error('[GET Analytics Summary Error]:', error);
    return NextResponse.json(
      { error: error.message || 'Internal Server Error' },
      { status: 500 }
    );
  }
}
