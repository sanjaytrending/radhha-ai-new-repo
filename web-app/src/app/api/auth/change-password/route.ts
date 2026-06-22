import { NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { getServerSession } from 'next-auth';
import { authOptions } from '../[...nextauth]/route';
import { db } from '@/lib/db/client';
import { writeAuditLog } from '@/lib/security/audit';

/**
 * POST /api/auth/change-password
 * Allows authenticated user to update their password.
 */
export async function POST(req: Request) {
  const ipAddress = req.headers.get('x-forwarded-for') || '0.0.0.0';
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const userId = (session.user as any).id;
    const hotelId = (session.user as any).hotel_id;
    const body = await req.json().catch(() => ({}));
    const { current_password, new_password } = body;

    if (!current_password || !new_password) {
      return NextResponse.json(
        { error: 'Current password and new password are required.' },
        { status: 400 }
      );
    }

    if (new_password.length < 8) {
      return NextResponse.json(
        { error: 'New password must be at least 8 characters long.' },
        { status: 400 }
      );
    }

    // Fetch current user details
    const userRes = await db.query(
      `SELECT password_hash FROM users WHERE id = $1`,
      [userId]
    );

    if (userRes.rowCount === 0) {
      return NextResponse.json({ error: 'User not found.' }, { status: 404 });
    }

    const user = userRes.rows[0];

    // Verify current password
    if (!bcrypt.compareSync(current_password, user.password_hash)) {
      return NextResponse.json({ error: 'Incorrect current password.' }, { status: 403 });
    }

    // Hash new password
    const hashedNew = await bcrypt.hash(new_password, 12);

    await db.query(
      `UPDATE users SET password_hash = $1 WHERE id = $2`,
      [hashedNew, userId]
    );

    writeAuditLog(
      userId,
      hotelId,
      'password_changed',
      'users',
      userId,
      null,
      ipAddress
    );

    return NextResponse.json({ success: true, message: 'Password updated successfully.' });
  } catch (error: any) {
    console.error('[POST /change-password]:', error);
    return NextResponse.json({ error: 'Internal server error.' }, { status: 500 });
  }
}
