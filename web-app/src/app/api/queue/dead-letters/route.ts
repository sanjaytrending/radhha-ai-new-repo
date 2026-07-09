import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { getDeadLetters, resolveDeadLetter, retryDeadLetter, getDeadLetterStats } from '@/lib/queue/dead-letter-queue';

const ADMIN_ROLES = ['Hotel Admin', 'Super Admin', 'Manager'];

export async function GET(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !session.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { hotel_id: sessionHotelId, role: userRole } = session.user as any;
    const { searchParams } = new URL(req.url);
    const hotelId = userRole === 'Super Admin'
      ? (searchParams.get('hotel_id') || sessionHotelId)
      : sessionHotelId;
    const status = searchParams.get('status') || undefined;
    const limit = parseInt(searchParams.get('limit') || '50', 10);

    const [items, stats] = await Promise.all([
      getDeadLetters(hotelId, status, limit),
      getDeadLetterStats(hotelId),
    ]);

    return NextResponse.json({ success: true, items, stats });
  } catch (error: any) {
    console.error('[GET Dead Letters Error]:', error);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !session.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { role: userRole } = session.user as any;
    if (!ADMIN_ROLES.includes(userRole)) {
      return NextResponse.json({ error: 'Forbidden: Admin access required.' }, { status: 403 });
    }

    const body = await req.json();
    const { id } = body;

    if (!id) {
      return NextResponse.json({ error: 'Missing dead letter id' }, { status: 400 });
    }

    await retryDeadLetter(id);
    return NextResponse.json({ success: true, message: 'Dead letter moved to retry queue.' });
  } catch (error: any) {
    console.error('[POST Retry Dead Letter Error]:', error);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}

export async function PATCH(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !session.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { role: userRole } = session.user as any;
    if (!ADMIN_ROLES.includes(userRole)) {
      return NextResponse.json({ error: 'Forbidden: Admin access required.' }, { status: 403 });
    }

    const body = await req.json();
    const { id } = body;

    if (!id) {
      return NextResponse.json({ error: 'Missing dead letter id' }, { status: 400 });
    }

    await resolveDeadLetter(id);
    return NextResponse.json({ success: true, message: 'Dead letter resolved.' });
  } catch (error: any) {
    console.error('[PATCH Resolve Dead Letter Error]:', error);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}
