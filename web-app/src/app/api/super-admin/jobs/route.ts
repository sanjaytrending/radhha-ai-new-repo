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
    const status = searchParams.get('status') || '';
    const source = searchParams.get('source') || '';
    const limit = parseInt(searchParams.get('limit') || '50', 10);
    const offset = parseInt(searchParams.get('offset') || '0', 10);

    const statsRes = await db.query(`
      SELECT
        COALESCE(SUM(CASE WHEN status = 'processing' THEN 1 ELSE 0 END), 0) AS running,
        COALESCE(SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END), 0) AS queued,
        COALESCE(SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END), 0) AS failed,
        COALESCE(SUM(CASE WHEN status = 'dead' THEN 1 ELSE 0 END), 0) AS dead_letter,
        COALESCE(AVG(retry_count), 0)::numeric(10,2) AS avg_retries,
        COUNT(*) AS total
      FROM retry_queue
    `);
    const deadLetterCountRes = await db.query('SELECT COUNT(*) AS count FROM dead_letter_queue');
    const stats = statsRes.rows[0];
    stats.dead_letter = parseInt(stats.dead_letter, 10) + parseInt(deadLetterCountRes.rows[0]?.count || '0', 10);

    let query = `
      SELECT id, hotel_id, source, status, retry_count, max_retries,
             last_error, created_at, last_attempt_at,
             NULL AS error_message, NULL AS resolved_at
      FROM retry_queue
      WHERE 1=1
    `;
    const params: any[] = [];
    let paramIdx = 1;

    if (status) {
      query += ` AND status = $${paramIdx++}`;
      params.push(status);
    }
    if (source) {
      query += ` AND source ILIKE $${paramIdx++}`;
      params.push(`%${source}%`);
    }

    query += ` ORDER BY created_at DESC LIMIT $${paramIdx++} OFFSET $${paramIdx++}`;
    params.push(limit, offset);

    const itemsRes = await db.query(query, params);
    const items = itemsRes.rows;

    return NextResponse.json({
      success: true,
      stats: {
        running: parseInt(stats.running, 10),
        queued: parseInt(stats.queued, 10),
        failed: parseInt(stats.failed, 10),
        dead_letter: parseInt(stats.dead_letter, 10),
        avg_retries: parseFloat(stats.avg_retries),
        total: parseInt(stats.total, 10),
      },
      items,
      pagination: { limit, offset },
    });
  } catch (error: any) {
    console.error('[GET Super Admin Jobs Error]:', error.message);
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
    const { action, jobId } = body;
    const ipAddress = req.headers.get('x-forwarded-for') || '127.0.0.1';
    const userAgent = req.headers.get('user-agent') || 'Unknown';

    if (!jobId) {
      return NextResponse.json({ error: 'Missing jobId' }, { status: 400 });
    }

    if (action === 'retry-job') {
      const job = await db.query('SELECT * FROM retry_queue WHERE id = $1', [jobId]);
      if (!job.rowCount) return NextResponse.json({ error: 'Job not found' }, { status: 404 });

      await db.query(
        `UPDATE retry_queue SET status = 'pending', retry_count = 0, last_error = NULL,
         next_retry_at = CURRENT_TIMESTAMP WHERE id = $1`,
        [jobId]
      );

      writeAuditLog(userId, job.rows[0].hotel_id || userId, 'retry_job', 'retry_queue', jobId, null, ipAddress, userAgent, { action, jobId });
      return NextResponse.json({ success: true, message: 'Job retry initiated.' });
    }

    if (action === 'cancel-job') {
      const job = await db.query('SELECT * FROM retry_queue WHERE id = $1', [jobId]);
      if (!job.rowCount) return NextResponse.json({ error: 'Job not found' }, { status: 404 });

      await db.query(
        `UPDATE retry_queue SET status = 'dead', last_error = 'Cancelled by Super Admin',
         last_attempt_at = CURRENT_TIMESTAMP WHERE id = $1`,
        [jobId]
      );

      writeAuditLog(userId, job.rows[0].hotel_id || userId, 'cancel_job', 'retry_queue', jobId, null, ipAddress, userAgent, { action, jobId });
      return NextResponse.json({ success: true, message: 'Job cancelled.' });
    }

    if (action === 'replay-job') {
      const dl = await db.query('SELECT * FROM dead_letter_queue WHERE id = $1', [jobId]);
      if (!dl.rowCount) return NextResponse.json({ error: 'Dead letter not found' }, { status: 404 });

      const item = dl.rows[0];
      const nextRetryAt = new Date(Date.now() + 5000).toISOString();

      await db.query(
        `INSERT INTO retry_queue (hotel_id, source, payload, priority, max_retries, next_retry_at, status)
         VALUES ($1, $2, $3, 5, $4, $5, 'pending')`,
        [item.hotel_id, item.source, item.payload, item.max_retries || 5, nextRetryAt]
      );

      await db.query(`UPDATE dead_letter_queue SET status = 'resolved', resolved_at = CURRENT_TIMESTAMP WHERE id = $1`, [jobId]);

      writeAuditLog(userId, item.hotel_id || userId, 'replay_job', 'dead_letter_queue', jobId, null, ipAddress, userAgent, { action, jobId });
      return NextResponse.json({ success: true, message: 'Job replayed from dead letter queue.' });
    }

    return NextResponse.json({ error: `Unsupported action: ${action}` }, { status: 400 });
  } catch (error: any) {
    console.error('[POST Super Admin Jobs Error]:', error.message);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}

export const dynamic = 'force-dynamic';
