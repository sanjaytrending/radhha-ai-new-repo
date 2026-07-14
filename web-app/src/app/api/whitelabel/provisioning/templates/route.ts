import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { ProvisioningService } from '@/lib/whitelabel';

export async function GET(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { searchParams } = new URL(req.url);
    const agencyId = searchParams.get('agencyId') || undefined;

    const templates = await ProvisioningService.getTemplates(agencyId);
    return NextResponse.json({ success: true, data: templates });
  } catch (error) {
    console.error('[Templates List Error]:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await req.json();
    const { agency_id, name, description, category, config } = body;

    if (!name || !category || !config) {
      return NextResponse.json({ error: 'name, category, and config are required' }, { status: 400 });
    }

    const template = await ProvisioningService.createTemplate({ agency_id, name, description, category, config, created_by: (session.user as any)?.id });
    return NextResponse.json({ success: true, data: template }, { status: 201 });
  } catch (error) {
    console.error('[Template Create Error]:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
