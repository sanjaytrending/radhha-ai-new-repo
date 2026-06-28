import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { db } from '@/lib/db/client';

const MANAGER_ROLES = ['Manager', 'Hotel Admin', 'Super Admin'];
const ADMIN_ROLES = ['Hotel Admin', 'Super Admin'];

/**
 * GET: Retrieves hotel KPI benchmarks.
 * If no benchmarks exist, inserts default targets.
 */
export async function GET() {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !session.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { hotel_id: hotelId, role: userRole } = session.user as any;
    if (!MANAGER_ROLES.includes(userRole)) {
      return NextResponse.json({ error: 'Forbidden: Manager access required.' }, { status: 403 });
    }

    const query = `
      SELECT id, hotel_id, target_occupancy::double precision as target_occupancy, 
             target_adr::double precision as target_adr, 
             target_revpar::double precision as target_revpar, 
             target_revenue::double precision as target_revenue, 
             target_deflection_rate::double precision as target_deflection_rate, 
             target_satisfaction::double precision as target_satisfaction
      FROM hotel_kpis
      WHERE hotel_id = $1
      LIMIT 1
    `;
    const result = await db.tenantQuery(hotelId, query, [hotelId]);

    if (result.rowCount === 0) {
      // Create defaults
      const insertQuery = `
        INSERT INTO hotel_kpis (hotel_id, target_occupancy, target_adr, target_revpar, target_revenue, target_deflection_rate, target_satisfaction)
        VALUES ($1, 75.00, 150.00, 112.50, 50000.00, 60.00, 4.50)
        RETURNING id, hotel_id, target_occupancy::double precision as target_occupancy, 
                  target_adr::double precision as target_adr, 
                  target_revpar::double precision as target_revpar, 
                  target_revenue::double precision as target_revenue, 
                  target_deflection_rate::double precision as target_deflection_rate, 
                  target_satisfaction::double precision as target_satisfaction
      `;
      const insertRes = await db.tenantQuery(hotelId, insertQuery, [hotelId]);
      return NextResponse.json({
        success: true,
        kpi: insertRes.rows[0],
      });
    }

    return NextResponse.json({
      success: true,
      kpi: result.rows[0],
    });

  } catch (error: any) {
    console.error('[GET Hotel KPIs Error]:', error);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}

/**
 * POST: Updates or creates hotel KPI benchmarks. Admin only.
 */
export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !session.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { hotel_id: hotelId, role: userRole } = session.user as any;
    if (!ADMIN_ROLES.includes(userRole)) {
      return NextResponse.json({ error: 'Forbidden: Admin access required to update KPI targets.' }, { status: 403 });
    }

    const body = await req.json();
    const {
      target_occupancy,
      target_adr,
      target_revpar,
      target_revenue,
      target_deflection_rate,
      target_satisfaction,
    } = body;

    const upsertQuery = `
      INSERT INTO hotel_kpis (
        hotel_id, target_occupancy, target_adr, target_revpar, target_revenue, target_deflection_rate, target_satisfaction
      )
      VALUES ($1, COALESCE($2, 75.00), COALESCE($3, 150.00), COALESCE($4, 112.50), COALESCE($5, 50000.00), COALESCE($6, 60.00), COALESCE($7, 4.50))
      ON CONFLICT (hotel_id) DO UPDATE SET
        target_occupancy = COALESCE(EXCLUDED.target_occupancy, hotel_kpis.target_occupancy),
        target_adr = COALESCE(EXCLUDED.target_adr, hotel_kpis.target_adr),
        target_revpar = COALESCE(EXCLUDED.target_revpar, hotel_kpis.target_revpar),
        target_revenue = COALESCE(EXCLUDED.target_revenue, hotel_kpis.target_revenue),
        target_deflection_rate = COALESCE(EXCLUDED.target_deflection_rate, hotel_kpis.target_deflection_rate),
        target_satisfaction = COALESCE(EXCLUDED.target_satisfaction, hotel_kpis.target_satisfaction)
      RETURNING id, hotel_id, target_occupancy::double precision as target_occupancy, 
                target_adr::double precision as target_adr, 
                target_revpar::double precision as target_revpar, 
                target_revenue::double precision as target_revenue, 
                target_deflection_rate::double precision as target_deflection_rate, 
                target_satisfaction::double precision as target_satisfaction
    `;

    const result = await db.tenantQuery(hotelId, upsertQuery, [
      hotelId,
      target_occupancy ? parseFloat(target_occupancy) : null,
      target_adr ? parseFloat(target_adr) : null,
      target_revpar ? parseFloat(target_revpar) : null,
      target_revenue ? parseFloat(target_revenue) : null,
      target_deflection_rate ? parseFloat(target_deflection_rate) : null,
      target_satisfaction ? parseFloat(target_satisfaction) : null,
    ]);

    return NextResponse.json({
      success: true,
      kpi: result.rows[0],
    });

  } catch (error: any) {
    console.error('[POST Hotel KPIs Error]:', error);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}
