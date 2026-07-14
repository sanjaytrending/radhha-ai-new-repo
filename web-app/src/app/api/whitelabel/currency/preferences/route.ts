import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { CurrencyService } from '@/lib/whitelabel';

export async function GET(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { searchParams } = new URL(req.url);
    const hotelId = searchParams.get('hotelId') || undefined;
    const agencyId = searchParams.get('agencyId') || undefined;

    const preferences = await CurrencyService.getPreferences(hotelId, agencyId);
    return NextResponse.json({ success: true, data: preferences });
  } catch (error) {
    console.error('[Currency Preferences Get Error]:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

export async function PUT(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { searchParams } = new URL(req.url);
    const hotelId = searchParams.get('hotelId') || undefined;
    const agencyId = searchParams.get('agencyId') || undefined;
    const body = await req.json();

    if (!body.base_currency) {
      return NextResponse.json({ error: 'base_currency is required' }, { status: 400 });
    }

    const preferences = await CurrencyService.upsertPreferences(hotelId, agencyId, body);
    return NextResponse.json({ success: true, data: preferences });
  } catch (error) {
    console.error('[Currency Preferences Update Error]:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
