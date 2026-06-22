import { NextResponse } from 'next/server';
import crypto from 'crypto';
import { getServerSession } from 'next-auth';
import { authOptions } from '../[...nextauth]/route';
import { db } from '@/lib/db/client';
import { sendVerificationEmail } from '@/lib/email/email';
import { writeAuditLog } from '@/lib/security/audit';

export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const userId = (session.user as any).id;
    const hotelId = (session.user as any).hotel_id;

    const userRes = await db.query(
      `SELECT id, email, name, email_verified FROM users WHERE id = $1`, [userId]
    );
    if (userRes.rowCount === 0) return NextResponse.json({ error: 'User not found.' }, { status: 404 });

    const user = userRes.rows[0];
    if (user.email_verified) {
      return NextResponse.json({ success: true, message: 'Email already verified.' });
    }

    await db.query(
      `UPDATE email_verification_tokens SET used_at = CURRENT_TIMESTAMP
       WHERE user_id = $1 AND used_at IS NULL`, [userId]
    );

    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);

    await db.query(
      `INSERT INTO email_verification_tokens (user_id, token_hash, expires_at) VALUES ($1, $2, $3)`,
      [userId, tokenHash, expiresAt]
    );

    const appUrl = process.env.NEXTAUTH_URL || 'http://localhost:3000';
    const verifyUrl = `${appUrl}/api/auth/verify-email?token=${rawToken}`;

    await sendVerificationEmail(user.email, user.name || 'User', verifyUrl);

    writeAuditLog(userId, hotelId, 'EMAIL_VERIFICATION_SENT', 'users', userId,
      null, null, null, { email: user.email });

    return NextResponse.json({ success: true, message: 'Verification email sent.' });
  } catch (error) {
    console.error('[POST /send-verification]:', error);
    return NextResponse.json({ error: 'Internal server error.' }, { status: 500 });
  }
}
