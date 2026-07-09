import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { z } from 'zod';
import { addGuestOccasion, getGuestOccasions, deleteGuestOccasion } from '@/lib/crm';

const uuidRegex = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

const createSchema = z.object({
  guest_id: z.string().regex(uuidRegex),
  occasion_type: z.enum(['birthday', 'anniversary', 'honeymoon', 'wedding', 'graduation', 'other']),
  occasion_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  description: z.string().optional(),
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

    if (!guestId || !uuidRegex.test(guestId)) {
      return NextResponse.json({ error: 'Valid guest_id is required' }, { status: 400 });
    }

    const effectiveHotelId = userRole === 'Super Admin'
      ? (searchParams.get('hotel_id') || hotelId)
      : hotelId;

    const occasions = await getGuestOccasions(effectiveHotelId, guestId);

    return NextResponse.json({ success: true, occasions });
  } catch (error: any) {
    console.error('[CRM Occasions GET Error]:', error);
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

    const { guest_id, occasion_type, occasion_date, description } = validation.data;
    const effectiveHotelId = userRole === 'Super Admin'
      ? (body.hotel_id || hotelId)
      : hotelId;

    const occasion = await addGuestOccasion(effectiveHotelId, guest_id, occasion_type, occasion_date, description);

    return NextResponse.json({ success: true, occasion }, { status: 201 });
  } catch (error: any) {
    console.error('[CRM Occasions POST Error]:', error);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !session.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { hotel_id: hotelId, role: userRole } = session.user as any;
    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id');

    if (!id || !uuidRegex.test(id)) {
      return NextResponse.json({ error: 'Valid occasion id is required' }, { status: 400 });
    }

    const effectiveHotelId = userRole === 'Super Admin'
      ? (searchParams.get('hotel_id') || hotelId)
      : hotelId;

    const deleted = await deleteGuestOccasion(effectiveHotelId, id);

    if (!deleted) {
      return NextResponse.json({ error: 'Occasion not found' }, { status: 404 });
    }

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error('[CRM Occasions DELETE Error]:', error);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}
