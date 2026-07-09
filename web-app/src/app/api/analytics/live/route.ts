import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { db } from '@/lib/db/client';

const MANAGER_ROLES = ['Manager', 'Hotel Admin', 'Super Admin'];

export async function GET(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !session.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { hotel_id: sessionHotelId, role: userRole } = session.user as any;
    if (!MANAGER_ROLES.includes(userRole)) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const { searchParams } = new URL(req.url);
    const hotelId = searchParams.get('hotel_id') || sessionHotelId;

    const activeConversationsRes = await db.tenantQuery(
      hotelId,
      `SELECT COUNT(*)::integer as count
       FROM conversations
       WHERE hotel_id = $1
         AND status IN ('new', 'active', 'ai_handling', 'human_handling', 'waiting_for_guest', 'waiting_for_staff')`,
      [hotelId]
    );

    const messagesTodayRes = await db.tenantQuery(
      hotelId,
      `SELECT COUNT(*)::integer as count
       FROM messages m
       JOIN conversations c ON m.conversation_id = c.id
       WHERE c.hotel_id = $1
         AND m.timestamp >= CURRENT_DATE`,
      [hotelId]
    );

    const aiResponseRateRes = await db.tenantQuery(
      hotelId,
      `SELECT
         COUNT(*) FILTER (WHERE responder_mode = 'ai')::integer as ai_handling,
         COUNT(*)::integer as total
       FROM conversations
       WHERE hotel_id = $1
         AND status IN ('new', 'active', 'ai_handling', 'human_handling', 'waiting_for_guest', 'waiting_for_staff')`,
      [hotelId]
    );

    const occupancyRes = await db.tenantQuery(
      hotelId,
      `SELECT COALESCE(occupancy_rate, 0)::double precision as occupancy
       FROM daily_pms_metrics
       WHERE hotel_id = $1 AND date = CURRENT_DATE`,
      [hotelId]
    );

    const aiRow = aiResponseRateRes.rows[0];
    const totalActive = parseInt(aiRow?.total || '0', 10);
    const aiHandling = parseInt(aiRow?.ai_handling || '0', 10);

    return NextResponse.json({
      success: true,
      data: {
        active_conversations_today: parseInt(activeConversationsRes.rows[0]?.count || '0', 10),
        messages_today: parseInt(messagesTodayRes.rows[0]?.count || '0', 10),
        ai_response_rate: totalActive > 0 ? Math.round((aiHandling / totalActive) * 10000) / 100 : 0,
        current_occupancy: parseFloat(occupancyRes.rows[0]?.occupancy || '0'),
      },
    });
  } catch (error: any) {
    console.error('[GET Live Analytics Error]:', error);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}
