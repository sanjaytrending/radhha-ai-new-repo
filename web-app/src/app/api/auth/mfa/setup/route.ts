import { NextResponse } from 'next/server';
import crypto from 'crypto';
import { getServerSession } from 'next-auth';
import { authOptions } from '../../[...nextauth]/route';
import { db } from '@/lib/db/client';
import { encryptSecret } from '@/lib/security/secrets';
import { writeAuditLog } from '@/lib/security/audit';

function encodeBase32(buffer: Buffer): string {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let result = '';
  let bits = 0;
  let value = 0;
  for (let i = 0; i < buffer.length; i++) {
    value = (value << 8) | buffer[i];
    bits += 8;
    while (bits >= 5) {
      result += alphabet[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) result += alphabet[(value << (5 - bits)) & 31];
  return result;
}

function generateBackupCodes(count = 8): string[] {
  return Array.from({ length: count }, () =>
    crypto.randomBytes(4).toString('hex').toUpperCase()
  );
}

/**
 * POST /api/auth/mfa/setup
 * Generates TOTP secret (encrypted), QR code URL, and 8 backup codes.
 * Does NOT enable MFA — call /confirm after verifying the code.
 */
export async function POST(_req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const userId = (session.user as any).id;
    const hotelId = (session.user as any).hotel_id;
    const userEmail = session.user.email || '';

    const userRes = await db.query(`SELECT mfa_enabled FROM users WHERE id = $1`, [userId]);
    if (userRes.rows[0]?.mfa_enabled) {
      return NextResponse.json(
        { error: 'MFA already enabled. Disable first to reconfigure.' }, { status: 409 }
      );
    }

    const secretBytes = crypto.randomBytes(20);
    const secretBase32 = encodeBase32(secretBytes);
    const encryptedSecret = encryptSecret(secretBase32);

    await db.query(
      `UPDATE users SET mfa_secret_encrypted = $1, mfa_enabled = FALSE WHERE id = $2`,
      [encryptedSecret, userId]
    );

    const backupCodes = generateBackupCodes();
    const issuer = 'RadhaAI';
    const label = encodeURIComponent(`${issuer}:${userEmail}`);
    const otpauthUrl = `otpauth://totp/${label}?secret=${secretBase32}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`;
    const qrCodeUrl = `https://api.qrserver.com/v1/create-qr-code/?size=200x200&data=${encodeURIComponent(otpauthUrl)}`;

    writeAuditLog(userId, hotelId, 'MFA_SETUP_INITIATED', 'users', userId);

    return NextResponse.json({
      success: true,
      secret: secretBase32,
      otp_auth_url: otpauthUrl,
      qr_code_url: qrCodeUrl,
      backup_codes: backupCodes,
    });
  } catch (error) {
    console.error('[POST /mfa/setup]:', error);
    return NextResponse.json({ error: 'Internal server error.' }, { status: 500 });
  }
}

export async function GET() {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const userId = (session.user as any).id;
    const userRes = await db.query(`SELECT mfa_enabled FROM users WHERE id = $1`, [userId]);
    return NextResponse.json({ mfa_enabled: userRes.rows[0]?.mfa_enabled || false });
  } catch (error) {
    console.error('[GET /mfa/setup]:', error);
    return NextResponse.json({ error: 'Internal server error.' }, { status: 500 });
  }
}
