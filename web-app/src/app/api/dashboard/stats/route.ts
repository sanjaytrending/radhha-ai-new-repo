import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { db } from '@/lib/db/client';

export async function GET(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !session.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { hotel_id: sessionHotelId, role: userRole } = session.user as any;

    // Super Admin may override hotel_id via query param; others use their session hotel
    const { searchParams } = new URL(req.url);
    const hotelId = userRole === 'Super Admin'
      ? (searchParams.get('hotel_id') || sessionHotelId)
      : sessionHotelId;

    // 1. Parallel execute all database queries to optimize latency
    const [
      roomsCountRes,
      bookedRes,
      blockedRes,
      bookingsCountRes,
      sourcesRes,
      revenueRes,
      activeChatsRes,
      aiUsageRes,
      whatsappUsageRes,
      checkInsRes,
      checkOutsRes,
      vipRes
    ] = await Promise.all([
      db.tenantQuery(hotelId, 'SELECT COUNT(*) as count FROM rooms WHERE hotel_id = $1', [hotelId]),
      db.tenantQuery(
        hotelId,
        `SELECT COUNT(DISTINCT room_id) as count FROM bookings 
         WHERE hotel_id = $1 
           AND status NOT IN ('cancelled', 'pending') 
           AND (CURRENT_DATE >= check_in AND CURRENT_DATE < check_out)`,
        [hotelId]
      ),
      db.tenantQuery(
        hotelId,
        `SELECT COUNT(DISTINCT room_id) as count FROM room_blocks 
         WHERE hotel_id = $1 
           AND (CURRENT_TIMESTAMP >= start_time AND CURRENT_TIMESTAMP <= end_time)`,
        [hotelId]
      ),
      db.tenantQuery(
        hotelId,
        `SELECT COUNT(*) as count FROM bookings 
         WHERE hotel_id = $1 AND created_at >= CURRENT_TIMESTAMP - INTERVAL '30 days'`,
        [hotelId]
      ),
      db.tenantQuery(
        hotelId,
        `SELECT source, COUNT(*) as count FROM bookings 
         WHERE hotel_id = $1 AND created_at >= CURRENT_TIMESTAMP - INTERVAL '30 days'
         GROUP BY source`,
        [hotelId]
      ),
      db.tenantQuery(
        hotelId,
        `SELECT SUM(total_amount) as total FROM bookings 
         WHERE hotel_id = $1 
           AND status != 'cancelled' 
           AND created_at >= CURRENT_TIMESTAMP - INTERVAL '30 days'`,
        [hotelId]
      ),
      db.tenantQuery(
        hotelId,
        `SELECT COUNT(*) as count FROM conversations 
         WHERE hotel_id = $1 AND status IN ('new', 'active', 'waiting_for_staff', 'human_handling')`,
        [hotelId]
      ),
      db.tenantQuery(
        hotelId,
        `SELECT COUNT(*) as tokens_count, SUM(cost) as total_cost 
         FROM ai_token_logs 
         WHERE hotel_id = $1 AND created_at >= CURRENT_TIMESTAMP - INTERVAL '30 days'`,
        [hotelId]
      ),
      db.tenantQuery(
        hotelId,
        `SELECT COUNT(*) as msg_count, SUM(cost) as total_cost 
         FROM whatsapp_message_costs 
         WHERE hotel_id = $1 AND timestamp >= CURRENT_TIMESTAMP - INTERVAL '30 days'`,
        [hotelId]
      ),
      db.tenantQuery(
        hotelId,
        `SELECT COUNT(*) as count FROM bookings WHERE hotel_id = $1 AND check_in = CURRENT_DATE AND status != 'cancelled'`,
        [hotelId]
      ),
      db.tenantQuery(
        hotelId,
        `SELECT COUNT(*) as count FROM bookings WHERE hotel_id = $1 AND check_out = CURRENT_DATE AND status != 'cancelled'`,
        [hotelId]
      ),
      db.tenantQuery(
        hotelId,
        `SELECT COUNT(*) as count FROM (
          SELECT guest_id FROM bookings 
          WHERE hotel_id = $1 AND status != 'cancelled'
          GROUP BY guest_id 
          HAVING SUM(total_amount) >= 10000
        ) vip`,
        [hotelId]
      )
    ]);

    const totalRooms = parseInt(roomsCountRes.rows[0]?.count || '0');
    const bookedRooms = parseInt(bookedRes.rows[0]?.count || '0');
    const blockedRooms = parseInt(blockedRes.rows[0]?.count || '0');

    const vacantRooms = Math.max(0, totalRooms - bookedRooms - blockedRooms);
    const occupancyPercentage = totalRooms > 0 ? Math.round((bookedRooms / totalRooms) * 100) : 0;

    const totalBookings30Days = parseInt(bookingsCountRes.rows[0]?.count || '0');

    const sources: Record<string, number> = {
      website: 0,
      whatsapp: 0,
      staff: 0,
      walk_in: 0,
      phone_call: 0,
      ota: 0,
    };
    sourcesRes.rows.forEach((row: any) => {
      if (row.source in sources) {
        sources[row.source] = parseInt(row.count);
      }
    });

    const revenue30Days = parseFloat(revenueRes.rows[0]?.total || '0.00');
    const activeChats = parseInt(activeChatsRes.rows[0]?.count || '0');
    const aiExecutions = parseInt(aiUsageRes.rows[0]?.tokens_count || '0');
    const aiCostUSD = parseFloat(aiUsageRes.rows[0]?.total_cost || '0.000000');
    const whatsappMessages = parseInt(whatsappUsageRes.rows[0]?.msg_count || '0');
    const whatsappCostUSD = parseFloat(whatsappUsageRes.rows[0]?.total_cost || '0.0000');
    const todayCheckIns = parseInt(checkInsRes.rows[0]?.count || '0');
    const todayCheckOuts = parseInt(checkOutsRes.rows[0]?.count || '0');
    const vipGuestsCount = parseInt(vipRes.rows[0]?.count || '0');

    return NextResponse.json({
      success: true,
      stats: {
        occupancy: {
          total_rooms: totalRooms,
          booked_rooms: bookedRooms,
          blocked_rooms: blockedRooms,
          vacant_rooms: vacantRooms,
          percentage: occupancyPercentage,
        },
        bookings: {
          count_30_days: totalBookings30Days,
          sources,
        },
        revenue: {
          amount_30_days: Math.round(revenue30Days * 100) / 100,
        },
        chats: {
          active_count: activeChats,
        },
        ai_metrics: {
          executions_30_days: aiExecutions,
          cost_usd: Math.round(aiCostUSD * 10000) / 10000,
        },
        whatsapp_metrics: {
          messages_30_days: whatsappMessages,
          cost_usd: Math.round(whatsappCostUSD * 100) / 100,
        },
        operations: {
          today_check_ins: todayCheckIns,
          today_check_outs: todayCheckOuts,
          vip_guests: vipGuestsCount,
        },
      },
    }, {
      headers: {
        // Edge-cache for 30s, serve stale for up to 60s while revalidating.
        // This prevents 12 DB queries per tab every 60s from hammering Supabase.
        'Cache-Control': 's-maxage=30, stale-while-revalidate=60',
      },
    });

  } catch (error: any) {
    console.error('[GET Dashboard Stats Error]:', error);
    return NextResponse.json(
      { error: error.message || 'Internal Server Error' },
      { status: 500 }
    );
  }
}
