import { NextResponse } from 'next/server';
import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import { db } from '@/lib/db/client';
import { writeAuditLog } from '@/lib/security/audit';
import { rateLimiter } from '@/lib/security/rate-limiter';

/**
 * POST /api/auth/reset-password
 * Single-use token. Expires 1 hour. Invalidates all active sessions on success.
 */
export async function POST(req: Request) {
  const ipAddress = req.headers.get('x-forwarded-for') || '0.0.0.0';
  try {
    // Rate-limit token-reset attempts to prevent reset-token brute force.
    // Aligned to forgot-password: 3 attempts / 15 min per IP.
    const rl = await rateLimiter.isRateLimited(`reset_password:${ipAddress}`, 3, 900, null, ipAddress);
    if (rl.limited) {
      return NextResponse.json({ error: 'Too many attempts. Please try again later.' }, { status: 429 });
    }

    const body = await req.json();
    const { token, new_password } = body;

    if (!token || !new_password) {
      return NextResponse.json({ error: 'token and new_password are required.' }, { status: 400 });
    }
    if (new_password.length < 8) {
      return NextResponse.json({ error: 'Password must be at least 8 characters.' }, { status: 400 });
    }

    const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
    const tokenRes = await db.query(
      `SELECT prt.id, prt.user_id, prt.expires_at, prt.used_at,
              u.hotel_id, u.email, u.name
       FROM password_reset_tokens prt
       JOIN users u ON u.id = prt.user_id
       WHERE prt.token_hash = $1`,
      [tokenHash]
    );

    if (tokenRes.rowCount === 0) {
      return NextResponse.json({ error: 'Invalid or expired reset token.' }, { status: 400 });
    }
    const row = tokenRes.rows[0];
    if (row.used_at) {
      return NextResponse.json({ error: 'This reset link has already been used.' }, { status: 400 });
    }
    if (new Date(row.expires_at) < new Date()) {
      return NextResponse.json({ error: 'Reset link expired. Please request a new one.' }, { status: 400 });
    }

    const newHash = await bcrypt.hash(new_password, 12);
    const pgClient = await db.getClient();
    try {
      await pgClient.query('BEGIN');
      await pgClient.query(
        `UPDATE users SET password_hash = $1, failed_login_attempts = 0, locked_until = NULL WHERE id = $2`,
        [newHash, row.user_id]
      );
      await pgClient.query(
        `UPDATE password_reset_tokens SET used_at = CURRENT_TIMESTAMP WHERE id = $1`,
        [row.id]
      );
      await pgClient.query(
        `UPDATE user_sessions SET is_active = FALSE WHERE user_id = $1 AND is_active = TRUE`,
        [row.user_id]
      );
      await pgClient.query('COMMIT');
    } catch (err) {
      await pgClient.query('ROLLBACK');
      throw err;
    } finally {
      pgClient.release();
    }

    writeAuditLog(
      row.user_id, row.hotel_id, 'PASSWORD_RESET_COMPLETED',
      'users', row.user_id, null, ipAddress, null,
      { email: row.email }
    );

    return NextResponse.json({ success: true, message: 'Password reset. Please sign in.' });
  } catch (error) {
    console.error('[POST /reset-password]:', error);
    return NextResponse.json({ error: 'Internal server error.' }, { status: 500 });
  }
}
