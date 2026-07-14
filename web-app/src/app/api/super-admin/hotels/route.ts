import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { superAdminAuthOptions } from '@/lib/auth-super-admin';
import { db } from '@/lib/db/client';

export async function GET(req: Request) {
  try {
    const session = await getServerSession(superAdminAuthOptions);
    if (!session || !session.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { role } = session.user as any;
    if (role !== 'Super Admin') {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    // Parse query params
    const { searchParams } = new URL(req.url);
    const search = searchParams.get('search') || '';
    const plan = searchParams.get('plan') || '';
    const status = searchParams.get('status') || '';
    const limit = parseInt(searchParams.get('limit') || '10', 10);
    const offset = parseInt(searchParams.get('offset') || '0', 10);
    const sortField = searchParams.get('sortField') || 'name';
    const sortOrder = searchParams.get('sortOrder') || 'asc';

    // Query list of plans to return to front-end for limit editing
    const plansRes = await db.query('SELECT id, name, max_rooms, max_staff, max_ai_tokens, max_whatsapp_messages, max_storage_bytes FROM plans');
    const plansList = plansRes.rows;

    // Call the security definer function to read all hotels bypassing RLS
    const hotelsRes = await db.query(
      `SELECT * FROM get_super_admin_hotels($1, $2, $3, $4, $5, $6, $7)`,
      [
        search,
        plan,
        status,
        limit,
        offset,
        sortField,
        sortOrder
      ]
    );

    const hotels = hotelsRes.rows;
    const totalCount = hotels.length > 0 ? parseInt(hotels[0].total_count || '0', 10) : 0;

    return NextResponse.json({
      success: true,
      hotels,
      plans: plansList,
      pagination: {
        total: totalCount,
        limit,
        offset,
      }
    });
  } catch (error: any) {
    console.error('[GET Super Admin Hotels Error]:', error.message);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}

export const dynamic = 'force-dynamic';
