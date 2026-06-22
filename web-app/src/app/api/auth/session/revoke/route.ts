import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import crypto from 'crypto';
import { authOptions } from '../../[...nextauth]/route';
import { db } from '@/lib/db/client';
import { writeAuditLog } from '@/lib/security/audit';

/**
 * GET: Lists active session devices and telemetry for the logged-in user.
 */
export async function GET(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !session.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const userId = (session.user as any).id;
    const hotelId = (session.user as any).hotel_id;

    // Retrieve active session telemetry details
    const sessionsQuery = `
      SELECT id, device_name, country, city, ip_address, user_agent, last_active_at, created_at, session_token_hash
      FROM user_sessions
      WHERE user_id = $1 AND revoked = FALSE AND expires_at > CURRENT_TIMESTAMP
      ORDER BY last_active_at DESC
    `;
    
    // Temporarily scope current tenant settings for RLS
    const client = await db.getClient();
    let rows: any[] = [];
    try {
      await client.query('BEGIN');
      await client.query("SELECT set_config('app.current_hotel_id', $1, true)", [hotelId]);
      const res = await client.query(sessionsQuery, [userId]);
      rows = res.rows;
      await client.query('COMMIT');
    } finally {
      client.release();
    }

    const currentSessionHash = crypto
      .createHash('sha256')
      .update((session.user as any).sessionToken || '')
      .digest('hex');

    const activeSessions = rows.map((row) => ({
      id: row.id,
      device_name: row.device_name || 'Unknown Device',
      location: `${row.city || 'Unknown City'}, ${row.country || 'Unknown Country'}`,
      ip_address: row.ip_address,
      last_active: row.last_active_at,
      created_at: row.created_at,
      is_current: row.session_token_hash === currentSessionHash
    }));

    return NextResponse.json({ success: true, sessions: activeSessions });
  } catch (err: any) {
    console.error('[GET Sessions Revocation Error]:', err);
    return NextResponse.json({ error: err.message || 'Internal Server Error' }, { status: 500 });
  }
}

/**
 * POST: Revokes user sessions (single or global lockout).
 */
export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !session.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const userId = (session.user as any).id;
    const hotelId = (session.user as any).hotel_id;
    const body = await req.json();
    const { targetSessionId, revokeAll, revokeCurrent } = body;

    const ipAddress = req.headers.get('x-forwarded-for') || '127.0.0.1';

    const client = await db.getClient();
    try {
      await client.query('BEGIN');
      await client.query("SELECT set_config('app.current_hotel_id', $1, true)", [hotelId]);

      if (revokeAll) {
        // Revoke all concurrent sessions for this user ID
        const revokeAllQuery = `
          UPDATE user_sessions 
          SET revoked = TRUE 
          WHERE user_id = $1
        `;
        await client.query(revokeAllQuery, [userId]);
        
        writeAuditLog(userId, hotelId, 'force_logout_all_devices', 'users', userId, null, ipAddress, null, {
          reason: 'User triggered logout from all active devices.'
        });
        
        await client.query('COMMIT');
        return NextResponse.json({ success: true, message: 'All active sessions revoked successfully.' });
      }

      if (targetSessionId) {
        // Revoke a single targeted session ID
        const revokeSingleQuery = `
          UPDATE user_sessions 
          SET revoked = TRUE 
          WHERE id = $1 AND user_id = $2
        `;
        const result = await client.query(revokeSingleQuery, [targetSessionId, userId]);
        
        if (result.rowCount === 0) {
          await client.query('ROLLBACK');
          return NextResponse.json({ error: 'Session not found or already revoked.' }, { status: 404 });
        }

        writeAuditLog(userId, hotelId, 'revoke_session_device', 'user_sessions', targetSessionId, null, ipAddress, null, {
          revoked_session_id: targetSessionId
        });

        await client.query('COMMIT');
        return NextResponse.json({ success: true, message: 'Session revoked successfully.' });
      }

      // Revoke the current active session
      const sessionToken = (session as any).user?.sessionToken || (session as any).sessionToken;
      if (sessionToken) {
        const sessionTokenHash = crypto.createHash('sha256').update(sessionToken).digest('hex');
        const revokeCurrentQuery = `
          UPDATE user_sessions 
          SET revoked = TRUE 
          WHERE session_token_hash = $1 AND user_id = $2
        `;
        const result = await client.query(revokeCurrentQuery, [sessionTokenHash, userId]);
        
        writeAuditLog(userId, hotelId, 'logout_session_revocation', 'user_sessions', userId, null, ipAddress, null, {
          reason: 'User logged out; active database session invalidated.'
        });

        await client.query('COMMIT');
        return NextResponse.json({ success: true, message: 'Current session revoked successfully.' });
      }

      await client.query('ROLLBACK');
      return NextResponse.json({ error: 'Missing parameters to identify target session.' }, { status: 400 });
    } catch (innerErr) {
      await client.query('ROLLBACK');
      throw innerErr;
    } finally {
      client.release();
    }

  } catch (err: any) {
    console.error('[POST Sessions Revocation Error]:', err);
    return NextResponse.json({ error: err.message || 'Internal Server Error' }, { status: 500 });
  }
}
