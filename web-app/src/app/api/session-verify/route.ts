import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db/client';
import crypto from 'crypto';

/**
 * POST /api/session-verify
 * Internal endpoint called by middleware to check if a session token is still valid.
 * Validated by x-internal-secret header to prevent external abuse.
 */
export async function POST(req: NextRequest) {
  try {
    // Verify internal secret to prevent external abuse
    const internalSecret = req.headers.get('x-internal-secret');
    if (!internalSecret || internalSecret !== process.env.INTERNAL_API_SECRET) {
      return NextResponse.json({ valid: false, error: 'Forbidden' }, { status: 403 });
    }

    const body = await req.json().catch(() => ({}));
    const { sessionToken } = body;

    if (!sessionToken || typeof sessionToken !== 'string') {
      return NextResponse.json({ valid: false, error: 'Missing session token' }, { status: 400 });
    }

    // Hash the session token to look up in user_sessions table
    const sessionTokenHash = crypto.createHash('sha256').update(sessionToken).digest('hex');

    const res = await db.query(
      `SELECT id, user_id, hotel_id, expires_at, revoked_at
       FROM lookup_session_by_token_hash($1)
       LIMIT 1`,
      [sessionTokenHash]
    );

    if (!res.rowCount || res.rowCount === 0) {
      return NextResponse.json({ valid: false, reason: 'Session not found' });
    }

    const session = res.rows[0];

    // Check if session has been explicitly revoked
    if (session.revoked_at) {
      return NextResponse.json({ valid: false, reason: 'Session revoked' });
    }

    // Check if session has expired
    const now = new Date();
    const expiresAt = new Date(session.expires_at);
    if (expiresAt <= now) {
      return NextResponse.json({ valid: false, reason: 'Session expired' });
    }

    // Check if hotel is suspended or archived
    if (session.hotel_id) {
      const hotelRes = await db.query(
        `SELECT status FROM hotels WHERE id = $1 LIMIT 1`,
        [session.hotel_id]
      );
      if (hotelRes.rowCount && hotelRes.rowCount > 0) {
        const hStatus = hotelRes.rows[0].status;
        if (hStatus === 'suspended' || hStatus === 'archived') {
          return NextResponse.json({ 
            valid: false, 
            reason: `hotel_${hStatus}`, 
            hotelStatus: hStatus 
          });
        }
      }
    }

    return NextResponse.json({
      valid: true,
      userId: session.user_id,
      hotelId: session.hotel_id,
    });
  } catch (error: any) {
    console.error('[Session Verify Error]:', error.message);
    return NextResponse.json({ valid: false, error: 'Internal server error' }, { status: 500 });
  }
}
export const dynamic = 'force-dynamic';
