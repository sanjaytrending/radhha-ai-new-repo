import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { MarketplaceService } from '@/lib/whitelabel';

export async function POST(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await req.json();
    const { itemId, hotelId, version } = body;

    if (!itemId) {
      return NextResponse.json({ error: 'itemId is required' }, { status: 400 });
    }

    const installation = await MarketplaceService.install(hotelId, undefined, itemId, version, (session.user as any)?.id);
    return NextResponse.json({ success: true, data: installation }, { status: 201 });
  } catch (error: any) {
    console.error('[Marketplace Install Error]:', error);
    const message = error.message || 'Internal Server Error';
    return NextResponse.json({ error: message }, { status: message.includes('not found') ? 404 : 500 });
  }
}
