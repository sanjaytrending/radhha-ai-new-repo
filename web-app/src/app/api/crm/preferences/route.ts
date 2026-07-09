import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { z } from 'zod';
import { getOrCreateGuestPreferences, updateGuestPreferences } from '@/lib/crm';

const uuidRegex = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

const updateSchema = z.object({
  guest_id: z.string().regex(uuidRegex),
  food_preferences: z.array(z.string()).optional(),
  language_preference: z.string().max(50).optional(),
  room_choice: z.string().max(255).optional(),
  bed_type: z.string().max(50).optional(),
  floor_preference: z.string().max(50).optional(),
  special_requests: z.string().optional(),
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

    const preferences = await getOrCreateGuestPreferences(effectiveHotelId, guestId);

    return NextResponse.json({ success: true, preferences });
  } catch (error: any) {
    console.error('[CRM Preferences GET Error]:', error);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}

export async function PUT(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !session.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { hotel_id: hotelId, role: userRole } = session.user as any;
    const body = await req.json();

    const validation = updateSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json(
        { error: 'Validation failed', details: validation.error.flatten().fieldErrors },
        { status: 400 }
      );
    }

    const { guest_id, ...data } = validation.data;
    const effectiveHotelId = userRole === 'Super Admin'
      ? (body.hotel_id || hotelId)
      : hotelId;

    const preferences = await updateGuestPreferences(effectiveHotelId, guest_id, data);

    return NextResponse.json({ success: true, preferences });
  } catch (error: any) {
    console.error('[CRM Preferences PUT Error]:', error);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}
