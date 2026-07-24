import { NextRequest, NextResponse } from 'next/server';
import { getToken } from 'next-auth/jwt';
import { db } from '@/lib/db/client';

export async function GET(req: NextRequest) {
  try {
    const token = await getToken({ req, secret: process.env.NEXTAUTH_SECRET, cookieName: 'sa.session-token' });
    if (!token || (token as any).role !== 'Super Admin') {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const status = searchParams.get('status') || '';

    let where = '';
    const params: any[] = [];
    if (status) { where = 'WHERE b.status = $1'; params.push(status); }

    const res = await db.query(
      `SELECT b.*, u.email as created_by_email,
        (SELECT COUNT(*) FROM broadcast_recipients WHERE broadcast_id = b.id)::integer as recipient_count,
        (SELECT COUNT(*) FROM broadcast_recipients WHERE broadcast_id = b.id AND delivered_at IS NOT NULL)::integer as delivered_count
       FROM broadcasts b
       LEFT JOIN users u ON b.created_by = u.id
       ${where}
       ORDER BY b.created_at DESC
       LIMIT 50`,
      params
    );

    const stats = await db.query(`
      SELECT
        COUNT(*)::integer as total,
        COUNT(*) FILTER (WHERE status = 'draft')::integer as draft_count,
        COUNT(*) FILTER (WHERE status = 'scheduled')::integer as scheduled_count,
        COUNT(*) FILTER (WHERE status = 'sent')::integer as sent_count,
        COUNT(*) FILTER (WHERE status = 'sending')::integer as sending_count
      FROM broadcasts
    `);

    return NextResponse.json({ success: true, broadcasts: res.rows, stats: stats.rows[0] });
  } catch (err: any) {
    console.error('[Broadcasts GET]', err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const token = await getToken({ req, secret: process.env.NEXTAUTH_SECRET, cookieName: 'sa.session-token' });
    if (!token || (token as any).role !== 'Super Admin') {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json();
    const { action } = body;

    if (action === 'create') {
      const { title, message, type, channels, target_filter, scheduled_at } = body;
      const res = await db.query(
        `INSERT INTO broadcasts (title, message, type, channels, target_filter, scheduled_at, status, created_by)
         VALUES ($1,$2,$3,$4,$5,$6,'draft',$7) RETURNING *`,
        [title, message, type || 'info', JSON.stringify(channels || ['dashboard']), JSON.stringify(target_filter || {}), scheduled_at || null, (token as any).id]
      );
      return NextResponse.json({ success: true, broadcast: res.rows[0] });
    }

    if (action === 'send') {
      const { broadcast_id } = body;
      const bcRes = await db.query(`SELECT * FROM broadcasts WHERE id = $1`, [broadcast_id]);
      if (bcRes.rows.length === 0) return NextResponse.json({ error: 'Not found' }, { status: 404 });
      const bc = bcRes.rows[0];

      await db.query(`UPDATE broadcasts SET status = 'sending', updated_at = CURRENT_TIMESTAMP WHERE id = $1`, [broadcast_id]);

      let hotelWhere = '1=1';
      const tf = bc.target_filter || {};
      const hotelParams: any[] = [];
      let hpIdx = 1;
      if (tf.all_hotels) {
        hotelWhere = '1=1';
      } else {
        const conditions: string[] = [];
        if (tf.plan) { conditions.push(`plan_type = $${hpIdx++}`); hotelParams.push(tf.plan); }
        if (tf.country) { conditions.push(`country = $${hpIdx++}`); hotelParams.push(tf.country); }
        if (tf.region) { conditions.push(`region = $${hpIdx++}`); hotelParams.push(tf.region); }
        hotelWhere = conditions.length ? conditions.join(' AND ') : '1=1';
      }

      const hotels = await db.query(`SELECT id FROM hotels WHERE status = 'active' AND ${hotelWhere}`, hotelParams);
      for (const h of hotels.rows) {
        await db.query(
          `INSERT INTO broadcast_recipients (broadcast_id, hotel_id) VALUES ($1,$2) ON CONFLICT DO NOTHING`,
          [broadcast_id, h.id]
        );
      }

      await db.query(
        `UPDATE broadcasts SET status = 'sent', sent_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP WHERE id = $1`,
        [broadcast_id]
      );
      return NextResponse.json({ success: true, recipientCount: hotels.rowCount });
    }

    if (action === 'schedule') {
      const { broadcast_id, scheduled_at } = body;
      await db.query(
        `UPDATE broadcasts SET status = 'scheduled', scheduled_at = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2`,
        [scheduled_at, broadcast_id]
      );
      return NextResponse.json({ success: true });
    }

    if (action === 'cancel') {
      const { broadcast_id } = body;
      await db.query(
        `UPDATE broadcasts SET status = 'cancelled', updated_at = CURRENT_TIMESTAMP WHERE id = $1`,
        [broadcast_id]
      );
      return NextResponse.json({ success: true });
    }

    return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
  } catch (err: any) {
    console.error('[Broadcasts POST]', err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
