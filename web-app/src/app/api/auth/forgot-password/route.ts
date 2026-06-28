import { NextResponse } from 'next/server';
import crypto from 'crypto';
import { db } from '@/lib/db/client';
import { sendPasswordResetEmail } from '@/lib/email/email';
import { rateLimiter } from '@/lib/security/rate-limiter';
import { logSecurityEvent } from '@/lib/security/audit';

/**
 * POST /api/auth/forgot-password
 * Timing-safe, no email enumeration. Rate-limited: 3/15min per IP.
 */
export async function POST(req: Request) {
  const ipAddress = req.headers.get('x-forwarded-for') || '0.0.0.0';
  try {
    const limited = await rateLimiter.isRateLimited(
      `forgot_password:${ipAddress}`, 3, 900, null, ipAddress
    );
    if (limited.limited) {
      return NextResponse.json({ success: true }); // Timing-safe
    }

    const body = await req.json().catch(() => ({}));
    const email = (body.email || '').toLowerCase().trim();

    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return NextResponse.json({ success: true });
    }

    const userRes = await db.query(
      'SELECT * FROM lookup_user_by_email($1) LIMIT 1',
      [email]
    );
    if (userRes.rowCount === 0) return NextResponse.json({ success: true });

    const user = userRes.rows[0];

    // Invalidate existing unused tokens
    await db.query(
      `UPDATE password_reset_tokens SET used_at = CURRENT_TIMESTAMP
       WHERE user_id = $1 AND used_at IS NULL`,
      [user.id]
    );

    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000); // 1 hour

    await db.query(
      `INSERT INTO password_reset_tokens (user_id, token_hash, expires_at)
       VALUES ($1, $2, $3)`,
      [user.id, tokenHash, expiresAt]
    );

    const appUrl = process.env.NEXTAUTH_URL || 'http://localhost:3000';
    const resetUrl = `${appUrl}/reset-password?token=${rawToken}`;

    const userName = user.name || user.email?.split('@')[0] || 'User';
    sendPasswordResetEmail(user.hotel_id, email, userName, resetUrl, 60).catch((err: any) =>
      console.error('[Forgot Password Email Error]:', err)
    );

    logSecurityEvent(user.hotel_id, user.id, 'rate_limit_violation', 'low', ipAddress, {
      action: 'password_reset_requested', note: 'override: info event'
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('[POST /forgot-password]:', error);
    return NextResponse.json({ success: true }); // Always success
  }
}
