import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { RegionalService } from '@/lib/whitelabel';

export async function GET(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { searchParams } = new URL(req.url);
    const regionCode = searchParams.get('regionCode') || undefined;
    const providerType = searchParams.get('providerType');

    if (!providerType) {
      return NextResponse.json({ error: 'providerType query parameter is required' }, { status: 400 });
    }

    const providers = await RegionalService.getAllProvidersByType(providerType, regionCode);
    return NextResponse.json({ success: true, data: providers });
  } catch (error) {
    console.error('[Providers Get Error]:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
