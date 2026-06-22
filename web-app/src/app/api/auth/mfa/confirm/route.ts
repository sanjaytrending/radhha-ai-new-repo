import { NextResponse } from 'next/server';
import crypto from 'crypto';
import { getServerSession } from 'next-auth';
import { authOptions } from '../../[...nextauth]/route';
import { db } from '@/lib/db/client';
import { decryptSecret } from '@/lib/security/secrets';
import { verifyTOTP } from '@/lib/security/totp';
import { writeAuditLog } from '@/lib/security/audit';

/**
 * POST /api/auth/mfa/confirm
 * Validates TOTP, stores hashed backup codes, activates MFA.
 */
export async function POST(req: Request) {
  const ipAddress = req.headers.get('x-forwarded-for') || '0.0.0.0';
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const userId = (session.user as any).id;
    const hotelId = (session.user as any).hotel_id;
    const { totp_token, backup_codes } = await req.json();

    if (!totp_token) return NextResponse.json({ error: 'totp_token is required.' }, { status: 400 });

    const userRes = await db.query(
      `SELECT mfa_enabled, mfa_secret_encrypted FROM users WHERE id = $1`, [userId]
    );
    if (userRes.rowCount === 0) return NextResponse.json({ error: 'User not found.' }, { status: 404 });

    const user = userRes.rows[0];
    if (user.mfa_enabled) return NextResponse.json({ error: 'MFA already active.' }, { status: 409 });
    if (!user.mfa_secret_encrypted) {
      return NextResponse.json({ error: 'No pending secret. Call /mfa/setup first.' }, { status: 400 });
    }

    const { decrypted: mfaSecret } = decryptSecret(user.mfa_secret_encrypted);
    if (!verifyTOTP(mfaSecret, totp_token.replace(/\s/g, ''))) {
      return NextResponse.json({ error: 'Invalid TOTP token.' }, { status: 400 });
    }

    // Hash backup codes
    const hashedCodes: string[] = (Array.isArray(backup_codes) ? backup_codes : []).map(
      (code: string) => crypto.createHash('sha256').update(code.toUpperCase().trim()).digest('hex')
    );

    await db.query(
      `UPDATE users SET mfa_enabled = TRUE, mfa_backup_codes = $1 WHERE id = $2`,
      [hashedCodes.length > 0 ? hashedCodes : null, userId]
    );

    writeAuditLog(userId, hotelId, 'MFA_ENABLED', 'users', userId, null, ipAddress);

    return NextResponse.json({ success: true, message: 'MFA enabled successfully.' });
  } catch (error) {
    console.error('[POST /mfa/confirm]:', error);
    return NextResponse.json({ error: 'Internal server error.' }, { status: 500 });
  }
}
