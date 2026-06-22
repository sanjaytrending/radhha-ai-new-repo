import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '../../auth/[...nextauth]/route';
import { db } from '@/lib/db/client';
import { enqueueBackgroundJob } from '@/lib/jobs/worker';

const MANAGER_ROLES = ['Manager', 'Hotel Admin', 'Super Admin'];

/**
 * GET: Lists all synchronized WhatsApp templates for a hotel.
 */
export async function GET(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !session.user) {
      return NextResponse.json({ error: 'Unauthorized: Session required.' }, { status: 401 });
    }

    const { hotel_id: sessionHotelId, role: userRole } = session.user as any;

    const { searchParams } = new URL(req.url);
    const hotelId = userRole === 'Super Admin'
      ? (searchParams.get('hotel_id') || sessionHotelId)
      : sessionHotelId;

    if (!hotelId) {
      return NextResponse.json({ error: 'hotel_id is required' }, { status: 400 });
    }

    const query = `
      SELECT id, hotel_id, name, language, category, components, status, meta_template_id, created_at, updated_at
      FROM whatsapp_templates
      WHERE hotel_id = $1
      ORDER BY name ASC
    `;
    const result = await db.tenantQuery(hotelId, query, [hotelId]);

    return NextResponse.json({
      success: true,
      templates: result.rows,
    });
  } catch (error: any) {
    console.error('[GET Templates Error]:', error);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}

/**
 * POST: Enqueues a template sync job with Meta Graph API.
 */
export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !session.user) {
      return NextResponse.json({ error: 'Unauthorized: Session required.' }, { status: 401 });
    }

    const { hotel_id: sessionHotelId, role: userRole } = session.user as any;
    if (!MANAGER_ROLES.includes(userRole)) {
      return NextResponse.json({ error: 'Forbidden: Insufficient privileges.' }, { status: 403 });
    }

    const body = await req.json();
    const hotel_id = userRole === 'Super Admin'
      ? (body.hotel_id || sessionHotelId)
      : sessionHotelId;

    if (!hotel_id) {
      return NextResponse.json({ error: 'hotel_id is required' }, { status: 400 });
    }

    // Schedule background templates sync job
    const jobId = await enqueueBackgroundJob(hotel_id, 'template_sync', {});

    return NextResponse.json({
      success: true,
      message: 'Templates synchronization scheduled in background.',
      job_id: jobId,
    });
  } catch (error: any) {
    console.error('[POST Templates Sync Error]:', error);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}
