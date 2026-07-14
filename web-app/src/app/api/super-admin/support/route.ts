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
    const priority = searchParams.get('priority') || '';
    const category = searchParams.get('category') || '';
    const search = searchParams.get('search') || '';
    const limit = parseInt(searchParams.get('limit') || '50');
    const offset = parseInt(searchParams.get('offset') || '0');

    let where = 'WHERE 1=1';
    const params: any[] = [];
    let paramIdx = 1;

    if (status) { where += ` AND t.status = $${paramIdx++}`; params.push(status); }
    if (priority) { where += ` AND t.priority = $${paramIdx++}`; params.push(priority); }
    if (category) { where += ` AND t.category = $${paramIdx++}`; params.push(category); }
    if (search) { where += ` AND (t.subject ILIKE $${paramIdx} OR h.name ILIKE $${paramIdx})`; params.push(`%${search}%`); paramIdx++; }

    const countRes = await db.query(`SELECT COUNT(*)::integer as count FROM support_tickets t JOIN hotels h ON t.hotel_id = h.id ${where}`, params);
    const total = countRes.rows[0]?.count || 0;

    const res = await db.query(
      `SELECT t.*, h.name as hotel_name, u.email as assigned_email
       FROM support_tickets t
       JOIN hotels h ON t.hotel_id = h.id
       LEFT JOIN users u ON t.assigned_to = u.id
       ${where}
       ORDER BY
         CASE t.priority WHEN 'critical' THEN 0 WHEN 'urgent' THEN 1 WHEN 'high' THEN 2 WHEN 'medium' THEN 3 WHEN 'low' THEN 4 END,
         t.created_at DESC
       LIMIT $${paramIdx} OFFSET $${paramIdx+1}`,
      [...params, limit, offset]
    );

    const stats = await db.query(`
      SELECT
        COUNT(*)::integer as total,
        COUNT(*) FILTER (WHERE status = 'open')::integer as open_count,
        COUNT(*) FILTER (WHERE status = 'assigned')::integer as assigned_count,
        COUNT(*) FILTER (WHERE status = 'in_progress')::integer as in_progress_count,
        COUNT(*) FILTER (WHERE status = 'waiting')::integer as waiting_count,
        COUNT(*) FILTER (WHERE status = 'resolved')::integer as resolved_count,
        COUNT(*) FILTER (WHERE status = 'closed')::integer as closed_count,
        COUNT(*) FILTER (WHERE status = 'escalated')::integer as escalated_count,
        COUNT(*) FILTER (WHERE priority IN ('urgent','critical'))::integer as urgent_count
      FROM support_tickets
    `);

    return NextResponse.json({ success: true, tickets: res.rows, stats: stats.rows[0], total });
  } catch (err: any) {
    console.error('[Support GET]', err);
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
      const { hotel_id, subject, description, category, priority } = body;
      const res = await db.query(
        `INSERT INTO support_tickets (hotel_id, subject, description, category, priority, created_by)
         VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
        [hotel_id, subject, description, category || 'general', priority || 'medium', (token as any).id]
      );
      return NextResponse.json({ success: true, ticket: res.rows[0] });
    }

    if (action === 'assign') {
      const { ticket_id, assigned_to } = body;
      const res = await db.query(
        `UPDATE support_tickets SET assigned_to = $1, status = 'assigned', updated_at = CURRENT_TIMESTAMP WHERE id = $2 RETURNING *`,
        [assigned_to, ticket_id]
      );
      return NextResponse.json({ success: true, ticket: res.rows[0] });
    }

    if (action === 'update-status') {
      const { ticket_id, status } = body;
      const resolvedAt = status === 'resolved' || status === 'closed' ? 'CURRENT_TIMESTAMP' : 'NULL';
      const res = await db.query(
        `UPDATE support_tickets SET status = $1, ${status === 'resolved' ? 'resolved_at = CURRENT_TIMESTAMP,' : ''} updated_at = CURRENT_TIMESTAMP WHERE id = $2 RETURNING *`,
        [status, ticket_id]
      );
      return NextResponse.json({ success: true, ticket: res.rows[0] });
    }

    if (action === 'add-message') {
      const { ticket_id, message, is_internal } = body;
      const msgRes = await db.query(
        `INSERT INTO support_ticket_messages (ticket_id, user_id, message, is_internal) VALUES ($1,$2,$3,$4) RETURNING *`,
        [ticket_id, (token as any).id, message, is_internal || false]
      );
      return NextResponse.json({ success: true, message: msgRes.rows[0] });
    }

    return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
  } catch (err: any) {
    console.error('[Support POST]', err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
