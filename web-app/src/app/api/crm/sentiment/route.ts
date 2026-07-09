import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { z } from 'zod';
import { logSentiment, getGuestSentimentHistory } from '@/lib/crm';

const uuidRegex = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

const createSchema = z.object({
  guest_id: z.string().regex(uuidRegex),
  conversation_id: z.string().regex(uuidRegex).nullable().optional(),
  sentiment: z.enum(['positive', 'neutral', 'negative', 'angry', 'satisfied']),
  confidence: z.number().min(0).max(1),
  source: z.enum(['ai', 'manual', 'feedback']),
  message: z.string().optional(),
});

export async function GET(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !session.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { hotel_id: hotelId, role: userRole } = session.user as any;
    const { searchParams } = new URL(req.url);
    const guestId = searchParams.get('guest_id');
    const limit = Math.min(parseInt(searchParams.get('limit') || '50'), 500);

    if (!guestId || !uuidRegex.test(guestId)) {
      return NextResponse.json({ error: 'Valid guest_id is required' }, { status: 400 });
    }

    const effectiveHotelId = userRole === 'Super Admin'
      ? (searchParams.get('hotel_id') || hotelId)
      : hotelId;

    const sentiments = await getGuestSentimentHistory(effectiveHotelId, guestId, limit);

    return NextResponse.json({ success: true, sentiments });
  } catch (error: any) {
    console.error('[CRM Sentiment GET Error]:', error);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !session.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { hotel_id: hotelId, role: userRole } = session.user as any;
    const body = await req.json();

    const validation = createSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json(
        { error: 'Validation failed', details: validation.error.flatten().fieldErrors },
        { status: 400 }
      );
    }

    const { guest_id, conversation_id, sentiment, confidence, source, message } = validation.data;
    const effectiveHotelId = userRole === 'Super Admin'
      ? (body.hotel_id || hotelId)
      : hotelId;

    const log = await logSentiment(
      effectiveHotelId,
      guest_id,
      conversation_id ?? null,
      sentiment,
      confidence,
      source,
      message
    );

    return NextResponse.json({ success: true, sentiment: log }, { status: 201 });
  } catch (error: any) {
    console.error('[CRM Sentiment POST Error]:', error);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}
