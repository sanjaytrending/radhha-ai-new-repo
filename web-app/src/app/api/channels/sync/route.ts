import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { triggerOutboundSync } from '@/lib/channel-manager/sync';

/**
 * POST: Manually triggers an outbound channel synchronization task.
 */
export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !session.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { hotel_id: hotelId } = session.user as any;
    const body = await req.json();

    const { room_type_id, sync_type, start_date, end_date } = body;

    if (!room_type_id) {
      return NextResponse.json({ error: 'Missing room_type_id' }, { status: 400 });
    }

    const allowedSyncTypes = ['availability', 'rates', 'restrictions', 'all'];
    if (!sync_type || !allowedSyncTypes.includes(sync_type)) {
      return NextResponse.json({ error: `Invalid sync_type. Allowed: ${allowedSyncTypes.join(', ')}` }, { status: 400 });
    }

    // Trigger sync engine to calculate allotments and queue jobs
    await triggerOutboundSync(
      hotelId,
      room_type_id,
      sync_type,
      start_date,
      end_date
    );

    return NextResponse.json({
      success: true,
      message: `Triggered outbound sync (${sync_type}) for room type ${room_type_id}`,
    });

  } catch (error: any) {
    console.error('[POST Manual Sync Error]:', error);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}
