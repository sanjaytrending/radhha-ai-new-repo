import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { getPaymentLink, checkPaymentStatus } from '@/lib/payments/links';

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { hotel_id: sessionHotelId } = session.user as any;
    const { id } = await params;

    const link = await getPaymentLink(sessionHotelId, id);
    if (!link) {
      return NextResponse.json({ error: 'Payment link not found.' }, { status: 404 });
    }

    return NextResponse.json({ success: true, link });
  } catch (error: any) {
    console.error('[GET /payments/links/[id] Error]:', error);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id } = await params;

    const result = await checkPaymentStatus(id);
    return NextResponse.json({ ...result, success: true });
  } catch (error: any) {
    console.error('[POST /payments/links/[id] Error]:', error);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}
