import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { db } from '@/lib/db/client';
import { AgencyService } from '@/lib/whitelabel';

export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const res = await db.query(
      `SELECT id, name, key_prefix, scopes, is_active, last_used_at, created_at
       FROM agency_api_keys WHERE agency_id = $1 ORDER BY created_at DESC`,
      [params.id]
    );

    return NextResponse.json({ success: true, data: res.rows });
  } catch (error) {
    console.error('[Agency API Keys List Error]:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await req.json();
    const { name, scopes } = body;

    if (!name) {
      return NextResponse.json({ error: 'name is required' }, { status: 400 });
    }

    const result = await AgencyService.createApiKey(params.id, name, scopes || ['read'], session.user?.id);
    return NextResponse.json({ success: true, data: result }, { status: 201 });
  } catch (error) {
    console.error('[Agency API Key Create Error]:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
