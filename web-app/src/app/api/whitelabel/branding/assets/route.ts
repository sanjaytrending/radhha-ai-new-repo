import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { BrandingService } from '@/lib/whitelabel';
import { db } from '@/lib/db/client';

export async function GET(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { searchParams } = new URL(req.url);
    const hotelId = searchParams.get('hotelId');

    if (!hotelId) {
      return NextResponse.json({ error: 'hotelId query parameter is required' }, { status: 400 });
    }

    const res = await db.query(
      `SELECT * FROM brand_assets WHERE hotel_id = $1 AND is_active = TRUE ORDER BY asset_type`,
      [hotelId]
    );

    return NextResponse.json({ success: true, data: res.rows });
  } catch (error) {
    console.error('[Assets Get Error]:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { searchParams } = new URL(req.url);
    const hotelId = searchParams.get('hotelId') || undefined;
    const agencyId = searchParams.get('agencyId') || undefined;
    const body = await req.json();

    const { asset_type, file_url, file_type, file_size, width, height, alt_text } = body;

    if (!asset_type || !file_url || !file_type) {
      return NextResponse.json({ error: 'asset_type, file_url, and file_type are required' }, { status: 400 });
    }

    const asset = await BrandingService.uploadAsset(hotelId, agencyId, {
      asset_type, file_url, file_type, file_size, width, height, alt_text, created_by: (session.user as any)?.id,
    });

    return NextResponse.json({ success: true, data: asset }, { status: 201 });
  } catch (error) {
    console.error('[Asset Upload Error]:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
