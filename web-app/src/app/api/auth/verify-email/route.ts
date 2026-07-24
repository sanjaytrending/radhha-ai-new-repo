import { NextResponse, NextRequest } from 'next/server';
import crypto from 'crypto';
import { db } from '@/lib/db/client';
import { writeAuditLog } from '@/lib/security/audit';
import { rateLimiter } from '@/lib/security/rate-limiter';

export async function GET(req: NextRequest) {
  const appUrl = process.env.NEXTAUTH_URL || 'http://localhost:3000';
  try {
    // Rate-limit verification-link consumption to prevent token brute force.
    // Aligned to forgot-password: 3 attempts / 15 min per IP, and a neutral
    // redirect on limit to avoid leaking the rate-limit state.
    const ipAddress = req.headers.get('x-forwarded-for') || '0.0.0.0';
    const rl = await rateLimiter.isRateLimited(`verify_email:${ipAddress}`, 3, 900, null, ipAddress);
    if (rl.limited) {
      return NextResponse.redirect(`${appUrl}/login`);
    }

    const token = new URL(req.url).searchParams.get('token');
    if (!token) return NextResponse.redirect(`${appUrl}/login?error=invalid_verification_link`);

    const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
    const tokenRes = await db.query(
      `SELECT evt.id, evt.user_id, evt.expires_at, evt.used_at, u.hotel_id, u.email
       FROM email_verification_tokens evt
       JOIN users u ON u.id = evt.user_id
       WHERE evt.token_hash = $1`, [tokenHash]
    );

    if (tokenRes.rowCount === 0) {
      return NextResponse.redirect(`${appUrl}/login?error=invalid_verification_link`);
    }
    const row = tokenRes.rows[0];
    if (row.used_at) return NextResponse.redirect(`${appUrl}/dashboard?verified=already`);
    if (new Date(row.expires_at) < new Date()) {
      return NextResponse.redirect(`${appUrl}/login?error=verification_link_expired`);
    }

    const pgClient = await db.getClient();
    try {
      await pgClient.query('BEGIN');
      await pgClient.query(`UPDATE users SET email_verified = TRUE WHERE id = $1`, [row.user_id]);
      await pgClient.query(
        `UPDATE email_verification_tokens SET used_at = CURRENT_TIMESTAMP WHERE id = $1`, [row.id]
      );
      await pgClient.query('COMMIT');
    } catch (err) {
      await pgClient.query('ROLLBACK');
      throw err;
    } finally {
      pgClient.release();
    }

    writeAuditLog(row.user_id, row.hotel_id, 'EMAIL_VERIFIED', 'users', row.user_id,
      null, null, null, { email: row.email });

    return NextResponse.redirect(`${appUrl}/dashboard?verified=true`);
  } catch (error) {
    console.error('[GET /verify-email]:', error);
    return NextResponse.redirect(`${appUrl}/login?error=verification_failed`);
  }
}
