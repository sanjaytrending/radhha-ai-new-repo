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

    const { searchParams } = new URL(req.url);
    const search = searchParams.get('search') || '';
    const action = searchParams.get('action') || '';
    const hotelIdParam = searchParams.get('hotelId') || '';
    const limit = parseInt(searchParams.get('limit') || '20', 10);
    const offset = parseInt(searchParams.get('offset') || '0', 10);

    const hotelId = hotelIdParam ? hotelIdParam : null;

    const auditRes = await db.query(
      `SELECT * FROM get_super_admin_audit_logs($1, $2, $3, $4, $5)`,
      [search, action, hotelId, limit, offset]
    );

    const logs = auditRes.rows;
    const totalCount = logs.length > 0 ? parseInt(logs[0].total_count || '0', 10) : 0;

    return NextResponse.json({
      success: true,
      logs,
      pagination: {
        total: totalCount,
        limit,
        offset
      }
    });
  } catch (error: any) {
    console.error('[GET Super Admin Audit Error]:', error.message);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}

export const dynamic = 'force-dynamic';
