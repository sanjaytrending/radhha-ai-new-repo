import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { ProvisioningService } from '@/lib/whitelabel';

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { id } = await params;
    const status = await ProvisioningService.getProvisioningStatus(id);
    if (!status) return NextResponse.json({ error: 'Provisioning job not found' }, { status: 404 });

    return NextResponse.json({ success: true, data: status });
  } catch (error) {
    console.error('[Provisioning Status Error]:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
