import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { db } from '@/lib/db/client';

export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const res = await db.query(
      `SELECT u.id, u.email, u.display_name, u.role, at.role as agency_role, at.invited_at, at.is_active
       FROM agency_team at JOIN users u ON u.id = at.user_id
       WHERE at.agency_id = $1 ORDER BY at.invited_at DESC`,
      [params.id]
    );

    return NextResponse.json({ success: true, data: res.rows });
  } catch (error) {
    console.error('[Agency Team List Error]:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await req.json();
    const { userId, role } = body;

    if (!userId || !role) {
      return NextResponse.json({ error: 'userId and role are required' }, { status: 400 });
    }

    const member = await AgencyService.addTeamMember(params.id, userId, role, session.user?.id);
    return NextResponse.json({ success: true, data: member }, { status: 201 });
  } catch (error) {
    console.error('[Agency Team Add Error]:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
