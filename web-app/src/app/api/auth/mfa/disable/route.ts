import { NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { getServerSession } from 'next-auth';
import { authOptions } from '../../[...nextauth]/route';
import { db } from '@/lib/db/client';
import { decryptSecret } from '@/lib/security/secrets';
import { verifyTOTP } from '@/lib/security/totp';
import { writeAuditLog } from '@/lib/security/audit';

/**
 * POST /api/auth/mfa/disable
 * Requires current password + TOTP. Clears MFA secret and backup codes.
 */
export async function POST(req: Request) {
  const ipAddress = req.headers.get('x-forwarded-for') || '0.0.0.0';
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const userId = (session.user as any).id;
    const hotelId = (session.user as any).hotel_id;
    const { password, totp_token } = await req.json();

    if (!password || !totp_token) {
      return NextResponse.json(
        { error: 'Current password and TOTP are required to disable MFA.' }, { status: 400 }
      );
    }

    const userRes = await db.query(
      `SELECT password_hash, mfa_enabled, mfa_secret_encrypted FROM users WHERE id = $1`, [userId]
    );
    if (userRes.rowCount === 0) return NextResponse.json({ error: 'User not found.' }, { status: 404 });

    const user = userRes.rows[0];
    if (!user.mfa_enabled) {
      return NextResponse.json({ error: 'MFA is not enabled.' }, { status: 400 });
    }

    if (!bcrypt.compareSync(password, user.password_hash)) {
      return NextResponse.json({ error: 'Incorrect password.' }, { status: 403 });
    }

    const { decrypted: mfaSecret } = decryptSecret(user.mfa_secret_encrypted);
    if (!verifyTOTP(mfaSecret, totp_token.replace(/\s/g, ''))) {
      return NextResponse.json({ error: 'Invalid TOTP token.' }, { status: 403 });
    }

    await db.query(
      `UPDATE users SET mfa_enabled = FALSE, mfa_secret_encrypted = NULL, mfa_backup_codes = NULL
       WHERE id = $1`, [userId]
    );

    writeAuditLog(userId, hotelId, 'MFA_DISABLED', 'users', userId, null, ipAddress);

    return NextResponse.json({ success: true, message: 'MFA disabled.' });
  } catch (error) {
    console.error('[POST /mfa/disable]:', error);
    return NextResponse.json({ error: 'Internal server error.' }, { status: 500 });
  }
}
