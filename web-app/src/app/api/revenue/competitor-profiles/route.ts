import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { createCompetitorProfile, updateCompetitorPrice, addCompetitorRoomCategory } from '@/lib/revenue';

export async function POST(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    const hotelId = (session.user as any).hotel_id;
    if (!hotelId) return NextResponse.json({ success: false, error: 'No hotel' }, { status: 400 });

    const body = await req.json();

    if (body.action === 'create-profile') {
      const profile = await createCompetitorProfile(hotelId, body);
      return NextResponse.json({ success: true, data: profile });
    }

    if (body.action === 'update-price' && body.competitorId && body.categoryId) {
      const result = await updateCompetitorPrice(hotelId, body.competitorId, body.categoryId, body);
      return NextResponse.json({ success: true, data: result });
    }

    if (body.action === 'add-category' && body.competitorId) {
      const category = await addCompetitorRoomCategory(hotelId, body.competitorId, {
        categoryName: body.categoryName,
        comparableRoomTypeId: body.comparableRoomTypeId || body.ourRoomTypeId,
        basePrice: body.basePrice || body.currentPrice,
      });
      return NextResponse.json({ success: true, data: category });
    }

    return NextResponse.json({ success: false, error: 'Invalid action' }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
