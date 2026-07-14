import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { RoleService } from '@/lib/whitelabel';

export async function POST(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await req.json();
    const { userId, roleSlug, hotelId, agencyId } = body;

    if (!userId || !roleSlug) {
      return NextResponse.json({ error: 'userId and roleSlug are required' }, { status: 400 });
    }

    const assignment = await RoleService.assignRole(userId, roleSlug, {
      hotel_id: hotelId,
      agency_id: agencyId,
      granted_by: (session.user as any)?.id,
    });

    return NextResponse.json({ success: true, data: assignment }, { status: 201 });
  } catch (error: any) {
    console.error('[Role Assign Error]:', error);
    const message = error.message || 'Internal Server Error';
    return NextResponse.json({ error: message }, { status: message.includes('not found') ? 404 : 500 });
  }
}
