import { NextResponse } from 'next/server';
import crypto from 'crypto';
import { db } from '@/lib/db/client';

export async function POST(req: Request) {
  try {
    const { sessionToken } = await req.json();
    if (!sessionToken) {
      return NextResponse.json({ valid: false, error: 'Session token is required.' }, { status: 400 });
    }

    const sessionTokenHash = crypto.createHash('sha256').update(sessionToken).digest('hex');

    // Query session record from database (selecting hotel_id and last_active_at for RLS updates and throttling)
    const query = `
      SELECT hotel_id, revoked, expires_at, last_active_at 
      FROM user_sessions 
      WHERE session_token_hash = $1
      LIMIT 1
    `;
    
    // Temporarily bypass RLS setup since this verification is run internally by middleware
    const client = await db.getClient();
    let row: any = null;
    try {
      await client.query('BEGIN');
      await client.query("SELECT set_config('app.current_hotel_id', '', true)");
      const res = await client.query(query, [sessionTokenHash]);
      row = res.rows[0];
      await client.query('COMMIT');
    } finally {
      client.release();
    }

    if (!row) {
      return NextResponse.json({ valid: false, reason: 'Session not found.' });
    }

    if (row.revoked) {
      return NextResponse.json({ valid: false, reason: 'Session has been revoked.' });
    }

    const expired = new Date(row.expires_at) < new Date();
    if (expired) {
      return NextResponse.json({ valid: false, reason: 'Session expired.' });
    }

    // Refresh last active timestamp asynchronously ONLY if it is older than 60 seconds (throttling locks)
    const now = Date.now();
    const lastActive = new Date(row.last_active_at).getTime();
    const timeDiffMs = now - lastActive;

    if (timeDiffMs > 60000) {
      // Execute the update inside the correct hotel ID context to comply with FORCE RLS
      db.tenantQuery(
        row.hotel_id,
        'UPDATE user_sessions SET last_active_at = CURRENT_TIMESTAMP WHERE session_token_hash = $1',
        [sessionTokenHash]
      ).catch((err) => {
        console.error('[Session Verify Active Update Failed]:', err.message);
      });
    }

    return NextResponse.json({ valid: true });
  } catch (err: any) {
    console.error('[Session Verify API Error]:', err);
    return NextResponse.json({ valid: false, error: err.message }, { status: 500 });
  }
}
