import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { SearchService } from '@/lib/search/service';

export async function GET(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !session.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const tenantId = (session.user as any).hotelId;
    const { searchParams } = new URL(req.url);
    const q = searchParams.get('q') || '';

    const searchService = new SearchService();
    const results = await searchService.search('subscription', q, tenantId);

    return NextResponse.json({
      success: true,
      results: results.items,
      count: results.count
    });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}