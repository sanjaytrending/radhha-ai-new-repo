import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { WhiteLabelOrchestrator } from '@/lib/whitelabel';

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { id } = await params;
    const dashboard = await WhiteLabelOrchestrator.getAgencyDashboard(id);
    return NextResponse.json({ success: true, data: dashboard });
  } catch (error) {
    console.error('[Agency Dashboard Error]:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
