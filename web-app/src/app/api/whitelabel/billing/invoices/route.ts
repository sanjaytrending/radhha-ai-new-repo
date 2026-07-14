import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { BillingService } from '@/lib/whitelabel';

export async function GET(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { searchParams } = new URL(req.url);
    const hotelId = searchParams.get('hotelId') || undefined;
    const agencyId = searchParams.get('agencyId') || undefined;
    const status = searchParams.get('status') || undefined;

    const invoices = await BillingService.getInvoices(hotelId, agencyId, status);
    return NextResponse.json({ success: true, data: invoices });
  } catch (error) {
    console.error('[Invoices List Error]:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
