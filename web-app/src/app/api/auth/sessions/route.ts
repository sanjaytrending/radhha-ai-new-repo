import { NextResponse } from 'next/server';
import { requireAnyAuthenticated } from '@/lib/auth-guards';
import { db } from '@/lib/db/client';
import crypto from 'crypto';

/**
 * GET /api/auth/sessions
 * Returns a list of active sessions for the authenticated user.
 */
export async function GET() {
  try {
    const sessionContext = await requireAnyAuthenticated();
    if (!sessionContext) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id: userId, hotel_id: hotelId } = sessionContext.user;

    let query = `
      SELECT id, ip_address, user_agent, device_name, country, city, created_at, expires_at, session_token_hash
      FROM user_sessions
      WHERE user_id = $1 AND revoked_at IS NULL AND expires_at > CURRENT_TIMESTAMP
      ORDER BY created_at DESC
    `;
    let params = [userId];

    let res;
    if (hotelId) {
      res = await db.tenantQuery(hotelId, query, params);
    } else {
      res = await db.query(query, params);
    }

    // Resolve current session token hash if available to mark is_current
    const activeSession = (sessionContext.user as any).sessionToken;
    const currentHash = activeSession
      ? crypto.createHash('sha256').update(activeSession).digest('hex')
      : null;

    const sessions = res.rows.map((row: any) => ({
      id: row.id,
      ipAddress: row.ip_address,
      userAgent: row.user_agent,
      deviceName: row.device_name,
      country: row.country,
      city: row.city,
      createdAt: row.created_at,
      expiresAt: row.expires_at,
      isCurrent: currentHash ? row.session_token_hash === currentHash : false,
    }));

    return NextResponse.json({ success: true, sessions });
  } catch (error: any) {
    console.error('[GET Sessions Error]:', error.message);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

/**
 * DELETE /api/auth/sessions
 * Revokes a specific session.
 */
export async function DELETE(req: Request) {
  try {
    const sessionContext = await requireAnyAuthenticated();
    if (!sessionContext) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id: userId, hotel_id: hotelId } = sessionContext.user;
    const { searchParams } = new URL(req.url);
    const sessionId = searchParams.get('id');

    if (!sessionId) {
      return NextResponse.json({ error: 'Missing session ID' }, { status: 400 });
    }

    let query = `
      UPDATE user_sessions
      SET revoked_at = CURRENT_TIMESTAMP
      WHERE id = $1 AND user_id = $2 AND revoked_at IS NULL
    `;
    let params = [sessionId, userId];

    let res;
    if (hotelId) {
      res = await db.tenantQuery(hotelId, query, params);
    } else {
      res = await db.query(query, params);
    }

    if (res.rowCount === 0) {
      return NextResponse.json({ error: 'Session not found or already revoked' }, { status: 404 });
    }

    return NextResponse.json({ success: true, message: 'Session revoked successfully' });
  } catch (error: any) {
    console.error('[DELETE Session Error]:', error.message);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

/**
 * POST /api/auth/sessions
 * Supports bulk operations like revoking other sessions.
 */
export async function POST(req: Request) {
  try {
    const sessionContext = await requireAnyAuthenticated();
    if (!sessionContext) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id: userId, hotel_id: hotelId } = sessionContext.user;
    const body = await req.json().catch(() => ({}));
    const { action } = body;

    if (action === 'revoke_others') {
      const activeSession = (sessionContext.user as any).sessionToken;
      if (!activeSession) {
        return NextResponse.json({ error: 'Current session context not found' }, { status: 400 });
      }

      const currentHash = crypto.createHash('sha256').update(activeSession).digest('hex');

      let query = `
        UPDATE user_sessions
        SET revoked_at = CURRENT_TIMESTAMP
        WHERE user_id = $1 AND session_token_hash != $2 AND revoked_at IS NULL
      `;
      let params = [userId, currentHash];

      if (hotelId) {
        await db.tenantQuery(hotelId, query, params);
      } else {
        await db.query(query, params);
      }

      return NextResponse.json({ success: true, message: 'Other sessions revoked successfully' });
    }

    return NextResponse.json({ error: 'Unsupported action' }, { status: 400 });
  } catch (error: any) {
    console.error('[POST Sessions Error]:', error.message);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
