import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { CurrencyService } from '@/lib/whitelabel';

export async function POST(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await req.json();
    const { amount, from, to } = body;

    if (amount === undefined || !from || !to) {
      return NextResponse.json({ error: 'amount, from, and to are required' }, { status: 400 });
    }

    const result = await CurrencyService.convert(amount, from, to);
    return NextResponse.json({ success: true, data: result });
  } catch (error: any) {
    console.error('[Currency Convert Error]:', error);
    const message = error.message || 'Internal Server Error';
    return NextResponse.json({ error: message }, { status: message.includes('rate') ? 404 : 500 });
  }
}
