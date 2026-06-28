import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { db } from '@/lib/db/client';
import crypto from 'crypto';
import { invalidateSessionCache } from '@/lib/redis/cache';

/**
 * GET /api/auth/session/revoke
 * Lists all active (non-expired) sessions for the authenticated user.
 *
 * POST /api/auth/session/revoke
 * Revoke sessions: specific (targetSessionId), all other (revokeAll), or current (revokeCurrent)
 */
export async function GET(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const userId = (session.user as any).id;
    const hotelId = (session.user as any).hotel_id;
    const currentSessionToken = (session.user as any).sessionToken;

    // Hash current session token for comparison
    const currentSessionHash = currentSessionToken
      ? crypto.createHash('sha256').update(currentSessionToken).digest('hex')
      : null;

    const res = await db.tenantQuery(
      hotelId,
      `SELECT id, session_token_hash, ip_address, user_agent, device_name, country, city, created_at, expires_at, revoked_at
       FROM user_sessions
       WHERE user_id = $1
         AND (revoked_at IS NULL)
         AND expires_at > CURRENT_TIMESTAMP
       ORDER BY created_at DESC`,
      [userId]
    );

    const sessions = res.rows.map((s: any) => ({
      id: s.id,
      device_name: s.device_name || 'Unknown Device',
      location: s.country && s.country !== 'Local' ? s.country : s.city || 'Unknown',
      ip_address: s.ip_address || 'Unknown',
      last_active: s.created_at,
      created_at: s.created_at,
      is_current: currentSessionHash ? s.session_token_hash === currentSessionHash : false,
    }));

    return NextResponse.json({ success: true, sessions });
  } catch (error: any) {
    console.error('[Session List Error]:', error.message);
    return NextResponse.json({ success: false, error: 'Failed to fetch sessions' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const userId = (session.user as any).id;
    const hotelId = (session.user as any).hotel_id;
    const currentSessionToken = (session.user as any).sessionToken;
    const currentSessionHash = currentSessionToken
      ? crypto.createHash('sha256').update(currentSessionToken).digest('hex')
      : null;

    const body = await req.json().catch(() => ({}));
    const { targetSessionId, revokeAll, revokeCurrent } = body;

    // Revoke a specific session
    if (targetSessionId) {
      const res = await db.tenantQuery(
        hotelId,
        `UPDATE user_sessions
         SET revoked_at = CURRENT_TIMESTAMP
         WHERE id = $1 AND user_id = $2 AND revoked_at IS NULL
         RETURNING id, session_token_hash`,
        [targetSessionId, userId]
      );

      if (res.rowCount && res.rowCount > 0) {
        // Note: Cache invalidation skipped for specific session revocations
        // because the cache key uses the raw session token (not the hash),
        // and we only have the hash from the DB. The 5-second cache TTL
        // means stale entries expire quickly anyway.
      }

      return NextResponse.json({ success: true });
    }

    // Revoke all sessions except current
    if (revokeAll) {
      if (!currentSessionHash) {
        // If no current session token, revoke all non-current sessions
        const res = await db.tenantQuery(
          hotelId,
          `UPDATE user_sessions
           SET revoked_at = CURRENT_TIMESTAMP
           WHERE user_id = $1
             AND revoked_at IS NULL
             AND session_token_hash != $2`,
          [userId, currentSessionHash || '']
        );
        return NextResponse.json({ success: true, revokedCount: res.rowCount });
      }

      const res = await db.tenantQuery(
        hotelId,
        `UPDATE user_sessions
         SET revoked_at = CURRENT_TIMESTAMP
         WHERE user_id = $1
           AND revoked_at IS NULL
           AND id != (SELECT id FROM user_sessions WHERE session_token_hash = $2 LIMIT 1)`,
        [userId, currentSessionHash]
      );

      return NextResponse.json({ success: true, revokedCount: res.rowCount });
    }

    // Revoke current session (logout from this device)
    if (revokeCurrent && currentSessionHash) {
      await db.tenantQuery(
        hotelId,
        `UPDATE user_sessions
         SET revoked_at = CURRENT_TIMESTAMP
         WHERE session_token_hash = $1`,
        [currentSessionHash]
      );

      // Invalidate cache using the raw session token (not the hash),
      // because the middleware caches by raw token: session:${rawToken}
      if (currentSessionToken) {
        await invalidateSessionCache(currentSessionToken).catch(() => {});
      }

      return NextResponse.json({ success: true });
    }

    return NextResponse.json({ error: 'No action specified' }, { status: 400 });
  } catch (error: any) {
    console.error('[Session Revoke Error]:', error.message);
    return NextResponse.json({ success: false, error: 'Failed to revoke session' }, { status: 500 });
  }
}
