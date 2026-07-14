import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { superAdminAuthOptions } from '@/lib/auth-super-admin';
import { db } from '@/lib/db/client';
import { writeAuditLog } from '@/lib/security/audit';

export async function GET(req: Request) {
  try {
    const session = await getServerSession(superAdminAuthOptions);
    if (!session || !session.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const { role } = session.user as any;
    if (role !== 'Super Admin') {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const { searchParams } = new URL(req.url);
    const severity = searchParams.get('severity') || '';
    const category = searchParams.get('category') || '';
    const acknowledged = searchParams.get('acknowledged') || '';
    const resolved = searchParams.get('resolved') || '';
    const limit = parseInt(searchParams.get('limit') || '50', 10);
    const offset = parseInt(searchParams.get('offset') || '0', 10);

    let query = 'SELECT * FROM platform_alerts WHERE 1=1';
    const params: any[] = [];
    let idx = 1;

    if (severity) {
      query += ` AND severity = $${idx++}`;
      params.push(severity);
    }
    if (category) {
      query += ` AND category = $${idx++}`;
      params.push(category);
    }
    if (acknowledged === 'true') {
      query += ' AND acknowledged = true';
    } else if (acknowledged === 'false') {
      query += ' AND acknowledged = false';
    }
    if (resolved === 'true') {
      query += ' AND resolved = true';
    } else if (resolved === 'false') {
      query += ' AND resolved = false';
    }

    query += ' ORDER BY created_at DESC';
    query += ` LIMIT $${idx++} OFFSET $${idx++}`;
    params.push(limit, offset);

    const itemsRes = await db.query(query, params);

    const countsRes = await db.query(`
      SELECT
        COALESCE(SUM(CASE WHEN severity = 'info' THEN 1 ELSE 0 END), 0) AS info,
        COALESCE(SUM(CASE WHEN severity = 'warning' THEN 1 ELSE 0 END), 0) AS warning,
        COALESCE(SUM(CASE WHEN severity = 'error' THEN 1 ELSE 0 END), 0) AS error,
        COALESCE(SUM(CASE WHEN severity = 'critical' THEN 1 ELSE 0 END), 0) AS critical,
        COALESCE(SUM(CASE WHEN acknowledged = false AND resolved = false THEN 1 ELSE 0 END), 0) AS active,
        COUNT(*) AS total
      FROM platform_alerts
    `);

    return NextResponse.json({
      success: true,
      alerts: itemsRes.rows,
      counts: countsRes.rows[0],
      pagination: { limit, offset },
    });
  } catch (error: any) {
    console.error('[GET Super Admin Alerts Error]:', error.message);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const session = await getServerSession(superAdminAuthOptions);
    if (!session || !session.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const { role, id: userId } = session.user as any;
    if (role !== 'Super Admin') {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const body = await req.json().catch(() => ({}));
    const { action, alertId, title, message, severity, category, source, metadata } = body;
    const ipAddress = req.headers.get('x-forwarded-for') || '127.0.0.1';
    const userAgent = req.headers.get('user-agent') || 'Unknown';

    if (action === 'acknowledge-alert') {
      if (!alertId) return NextResponse.json({ error: 'Missing alertId' }, { status: 400 });
      const res = await db.query(
        `UPDATE platform_alerts SET acknowledged = true, acknowledged_by = $1, acknowledged_at = CURRENT_TIMESTAMP WHERE id = $2 RETURNING *`,
        [userId, alertId]
      );
      if (!res.rowCount) return NextResponse.json({ error: 'Alert not found' }, { status: 404 });
      writeAuditLog(userId, userId, 'acknowledge_alert', 'platform_alerts', alertId, null, ipAddress, userAgent, { action, alertId });
      return NextResponse.json({ success: true, alert: res.rows[0] });
    }

    if (action === 'resolve-alert') {
      if (!alertId) return NextResponse.json({ error: 'Missing alertId' }, { status: 400 });
      const res = await db.query(
        `UPDATE platform_alerts SET resolved = true, resolved_at = CURRENT_TIMESTAMP WHERE id = $1 RETURNING *`,
        [alertId]
      );
      if (!res.rowCount) return NextResponse.json({ error: 'Alert not found' }, { status: 404 });
      writeAuditLog(userId, userId, 'resolve_alert', 'platform_alerts', alertId, null, ipAddress, userAgent, { action, alertId });
      return NextResponse.json({ success: true, alert: res.rows[0] });
    }

    if (action === 'create-alert') {
      if (!title || !severity || !category) {
        return NextResponse.json({ error: 'Missing title, severity, or category' }, { status: 400 });
      }
      const res = await db.query(
        `INSERT INTO platform_alerts (title, message, severity, category, source, metadata)
         VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
        [title, message || '', severity, category, source || 'system', JSON.stringify(metadata || {})]
      );
      writeAuditLog(userId, userId, 'create_alert', 'platform_alerts', res.rows[0].id, null, ipAddress, userAgent, { action, title, severity, category });
      return NextResponse.json({ success: true, alert: res.rows[0] }, { status: 201 });
    }

    return NextResponse.json({ error: `Unsupported action: ${action}` }, { status: 400 });
  } catch (error: any) {
    console.error('[POST Super Admin Alerts Error]:', error.message);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}

export const dynamic = 'force-dynamic';
