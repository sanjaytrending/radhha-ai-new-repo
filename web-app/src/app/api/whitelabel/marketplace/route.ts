import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { MarketplaceService } from '@/lib/whitelabel';

export async function GET(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { searchParams } = new URL(req.url);
    const category = searchParams.get('category') || undefined;

    const items = await MarketplaceService.listItems(category);
    return NextResponse.json({ success: true, data: items });
  } catch (error) {
    console.error('[Marketplace List Error]:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await req.json();
    const { name, slug, description, category, item_type, version, price, currency, is_free, permissions_required, icon_url, documentation_url, metadata } = body;

    if (!name || !slug || !category || !item_type || !version || price === undefined) {
      return NextResponse.json({ error: 'name, slug, category, item_type, version, and price are required' }, { status: 400 });
    }

    const item = await MarketplaceService.publishItem({
      name, slug, description, category, item_type, version, price, currency, is_free,
      permissions_required, icon_url: icon_url || undefined, documentation_url: documentation_url || undefined, metadata, publisher_id: (session.user as any)?.id, publisher_name: (session.user as any)?.name || undefined,
    });

    return NextResponse.json({ success: true, data: item }, { status: 201 });
  } catch (error) {
    console.error('[Marketplace Publish Error]:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
