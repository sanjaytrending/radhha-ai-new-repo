import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { db } from '@/lib/db/client';

export async function GET() {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !session.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { role } = session.user as any;
    if (role !== 'Super Admin') {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const [
      totalsRes,
      topHotelsRes,
      dailyRes,
    ] = await Promise.all([
      db.query(`
        SELECT
          COUNT(*)::bigint AS total_messages,
          COUNT(*) FILTER (WHERE template_name IS NOT NULL)::bigint AS template_messages,
          COUNT(*) FILTER (WHERE media_type IS NOT NULL)::bigint AS media_messages,
          COALESCE(SUM(cost), 0)::float AS total_cost,
          COUNT(*) FILTER (WHERE status = 'failed')::bigint AS failures
        FROM whatsapp_message_costs
      `),
      db.query(`
        SELECT
          w.hotel_id,
          COUNT(*)::bigint AS messages,
          COALESCE(SUM(w.cost), 0)::float AS cost,
          COUNT(*) FILTER (WHERE w.status = 'failed')::bigint AS failures
        FROM whatsapp_message_costs w
        GROUP BY w.hotel_id
        ORDER BY messages DESC
        LIMIT 10
      `),
      db.query(`
        SELECT
          DATE(created_at) AS day,
          COUNT(*)::bigint AS messages,
          COALESCE(SUM(cost), 0)::float AS cost
        FROM whatsapp_message_costs
        WHERE created_at >= CURRENT_DATE - INTERVAL '30 days'
        GROUP BY DATE(created_at)
        ORDER BY day
      `),
    ]);

    const totals = totalsRes.rows[0] || {
      total_messages: 0, template_messages: 0, media_messages: 0,
      total_cost: 0, failures: 0,
    };

    // Count conversations and read/reply rates from messages table
    const [convRes, readReplyRes] = await Promise.all([
      db.query(`
        SELECT COUNT(DISTINCT conversation_id)::bigint AS total_conversations
        FROM messages
        WHERE channel = 'whatsapp'
      `),
      db.query(`
        SELECT
          COUNT(*) FILTER (WHERE read_at IS NOT NULL)::bigint AS read_count,
          COUNT(*) FILTER (WHERE reply_at IS NOT NULL)::bigint AS reply_count
        FROM messages
        WHERE channel = 'whatsapp'
      `),
    ]);

    const conv = convRes.rows[0] || { total_conversations: 0 };
    const readReply = readReplyRes.rows[0] || { read_count: 0, reply_count: 0 };
    const totalMsgs = parseInt(totals.total_messages, 10);

    return NextResponse.json({
      success: true,
      data: {
        totals: {
          totalMessages: totalMsgs,
          templateMessages: parseInt(totals.template_messages, 10),
          mediaMessages: parseInt(totals.media_messages, 10),
          totalConversations: parseInt(conv.total_conversations, 10),
          totalCost: parseFloat(totals.total_cost.toFixed(4)),
          failures: parseInt(totals.failures, 10),
          readRate: totalMsgs > 0 ? Math.round((parseInt(readReply.read_count, 10) / totalMsgs) * 10000) / 100 : 0,
          replyRate: totalMsgs > 0 ? Math.round((parseInt(readReply.reply_count, 10) / totalMsgs) * 10000) / 100 : 0,
        },
        topHotels: topHotelsRes.rows.map((r: any) => ({
          hotelId: r.hotel_id,
          messages: parseInt(r.messages, 10),
          cost: parseFloat(r.cost.toFixed(4)),
          failures: parseInt(r.failures, 10),
        })),
        daily: dailyRes.rows.map((r: any) => ({
          date: r.day,
          messages: parseInt(r.messages, 10),
          cost: parseFloat(r.cost.toFixed(4)),
        })),
      },
    });
  } catch (error: any) {
    console.error('[GET Super Admin WhatsApp Usage Error]:', error.message);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}

export const dynamic = 'force-dynamic';
