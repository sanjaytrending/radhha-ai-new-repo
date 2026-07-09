import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { exportGuestData, deleteGuestData } from '@/lib/security/data-retention';
import { writeAuditLog } from '@/lib/security/audit';

const ADMIN_ROLES = ['Hotel Admin', 'Super Admin'];

export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !session.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { hotel_id: sessionHotelId, role: userRole, id: userId } = session.user as any;
    if (!ADMIN_ROLES.includes(userRole)) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const body = await req.json();
    const { guest_id, hotel_id } = body;
    const hotelId = hotel_id || sessionHotelId;

    if (!guest_id) {
      return NextResponse.json({ error: 'guest_id is required' }, { status: 400 });
    }

    const data = await exportGuestData(hotelId, guest_id);

    const ipAddress = req.headers.get('x-forwarded-for') || '127.0.0.1';
    writeAuditLog(userId, hotelId, 'export_guest_data', 'guests', guest_id, null, ipAddress, null, {});

    return NextResponse.json({ success: true, data });
  } catch (error: any) {
    console.error('[POST Export Guest Data Error]:', error);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !session.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { hotel_id: sessionHotelId, role: userRole, id: userId } = session.user as any;
    if (!ADMIN_ROLES.includes(userRole)) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const { searchParams } = new URL(req.url);
    const guestId = searchParams.get('guest_id');
    const hotelId = searchParams.get('hotel_id') || sessionHotelId;

    if (!guestId) {
      return NextResponse.json({ error: 'guest_id query parameter is required' }, { status: 400 });
    }

    const result = await deleteGuestData(hotelId, guestId);

    const ipAddress = req.headers.get('x-forwarded-for') || '127.0.0.1';
    writeAuditLog(userId, hotelId, 'delete_guest_data', 'guests', guestId, null, ipAddress, null, {});

    return NextResponse.json({ success: true, message: 'Guest data deleted', result });
  } catch (error: any) {
    console.error('[DELETE Guest Data Error]:', error);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}
