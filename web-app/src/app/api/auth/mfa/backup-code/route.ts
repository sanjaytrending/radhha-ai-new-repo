import { NextResponse } from 'next/server';
import crypto from 'crypto';
import { db } from '@/lib/db/client';
import { writeAuditLog } from '@/lib/security/audit';
import { rateLimiter } from '@/lib/security/rate-limiter';

/**
 * POST /api/auth/mfa/backup-code
 * Allows login using a hashed single-use backup code instead of TOTP.
 * Called from the MFA challenge page when user selects "Use backup code".
 *
 * Body: { user_id, backup_code }
 * Returns: { success, session_token } — caller must then re-trigger signIn.
 *
 * Note: This endpoint is intentionally NOT session-protected (user isn't logged in yet).
 * Security is enforced via rate limiting on the backup code key + consumption.
 */
export async function POST(req: Request) {
  const ipAddress = req.headers.get('x-forwarded-for') || '0.0.0.0';
  try {
    const { user_id, backup_code } = await req.json();

    if (!user_id || !backup_code) {
      return NextResponse.json({ error: 'user_id and backup_code are required.' }, { status: 400 });
    }

    // IP & User-based rate limiting (5 attempts per 15 minutes)
    const limitResult = await rateLimiter.isRateLimited(
      `mfa_backup:${ipAddress}:${user_id}`,
      5,
      900,
      null,
      ipAddress
    );

    if (limitResult.limited) {
      return NextResponse.json(
        { error: 'Too many backup code attempts. Please try again later.' },
        { status: 429 }
      );
    }

    const cleanCode = backup_code.toUpperCase().trim().replace(/\s/g, '');
    const codeHash = crypto.createHash('sha256').update(cleanCode).digest('hex');

    // Fetch the user's backup codes array
    const userRes = await db.query(
      `SELECT id, hotel_id, mfa_enabled, mfa_backup_codes FROM users WHERE id = $1`,
      [user_id]
    );

    if (userRes.rowCount === 0) {
      return NextResponse.json({ error: 'Invalid backup code.' }, { status: 400 });
    }

    const user = userRes.rows[0];

    if (!user.mfa_enabled) {
      return NextResponse.json({ error: 'MFA is not enabled on this account.' }, { status: 400 });
    }

    const storedCodes: string[] = user.mfa_backup_codes || [];
    const matchIndex = storedCodes.findIndex((h: string) => h === codeHash);

    if (matchIndex === -1) {
      writeAuditLog(
        user_id, user.hotel_id, 'MFA_BACKUP_CODE_INVALID', 'users', user_id,
        null, ipAddress, null, { attempt_hash: codeHash.substring(0, 8) }
      );
      return NextResponse.json({ error: 'Invalid backup code.' }, { status: 400 });
    }

    // Consume backup code (remove from array — single-use)
    const updatedCodes = storedCodes.filter((_: string, i: number) => i !== matchIndex);
    await db.query(
      `UPDATE users SET mfa_backup_codes = $1 WHERE id = $2`,
      [updatedCodes.length > 0 ? updatedCodes : null, user_id]
    );

    writeAuditLog(
      user_id, user.hotel_id, 'MFA_BACKUP_CODE_USED', 'users', user_id,
      null, ipAddress, null, {
        remaining_codes: updatedCodes.length,
        warning: updatedCodes.length === 0 ? 'All backup codes exhausted' : undefined,
      }
    );

    return NextResponse.json({
      success: true,
      message: 'Backup code accepted.',
      remaining_codes: updatedCodes.length,
    });
  } catch (error) {
    console.error('[POST /mfa/backup-code]:', error);
    return NextResponse.json({ error: 'Internal server error.' }, { status: 500 });
  }
}
