import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { AgencyService } from '@/lib/whitelabel';

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { id } = await params;
    const agency = await AgencyService.getAgency(id);
    if (!agency) return NextResponse.json({ error: 'Agency not found' }, { status: 404 });

    return NextResponse.json({ success: true, data: agency });
  } catch (error) {
    console.error('[Agency Get Error]:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { id } = await params;
    const body = await req.json();
    const agency = await AgencyService.updateAgency(id, body);
    if (!agency) return NextResponse.json({ error: 'Agency not found' }, { status: 404 });

    return NextResponse.json({ success: true, data: agency });
  } catch (error) {
    console.error('[Agency Update Error]:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { id } = await params;
    const agency = await AgencyService.archiveAgency(id);
    return NextResponse.json({ success: true, data: agency });
  } catch (error) {
    console.error('[Agency Archive Error]:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
