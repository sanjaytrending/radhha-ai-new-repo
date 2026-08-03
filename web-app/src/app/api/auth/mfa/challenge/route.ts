import { NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { db } from '@/lib/db/client';

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => ({}));
    const email = (body.email || '').toLowerCase().trim();
    const password = body.password;

    if (!email || !password) {
      return NextResponse.json({ error: 'Email and password are required.' }, { status: 400 });
    }

    // Lookup user
    let userRes;
    try {
      userRes = await db.query(
        'SELECT * FROM lookup_user_by_email($1) LIMIT 1',
        [email]
      );
    } catch (dbErr: any) {
      console.error('[MFA Challenge DB Error]:', dbErr);
      return NextResponse.json({ error: 'Database Unavailable' }, { status: 500 });
    }

    if (userRes.rowCount === 0) {
      return NextResponse.json({ error: 'Invalid credentials.' }, { status: 401 });
    }

    const user = userRes.rows[0];

    // Check if hotel is suspended or archived
    if (user.hotel_id) {
      try {
        const hotelRes = await db.query('SELECT status FROM hotels WHERE id = $1', [user.hotel_id]);
        if (hotelRes.rowCount && hotelRes.rowCount > 0) {
          const hStatus = hotelRes.rows[0].status;
          if (hStatus === 'suspended' || hStatus === 'archived') {
            return NextResponse.json({ error: 'Account Disabled' }, { status: 403 });
          }
        }
      } catch (dbErr) {
        return NextResponse.json({ error: 'Database Unavailable' }, { status: 500 });
      }
    }

    // Check account lockout
    const now = new Date();
    if (user.locked_until && new Date(user.locked_until) > now) {
      return NextResponse.json(
        { error: `Account is locked. Please try again after ${new Date(user.locked_until).toLocaleTimeString()}.` },
        { status: 403 }
      );
    }

    // Verify password hash
    const passwordMatch = bcrypt.compareSync(password, user.password_hash);
    if (!passwordMatch) {
      const attempts = user.failed_login_attempts + 1;
      let lockedUntil: Date | null = null;
      if (attempts >= 15) {
        lockedUntil = new Date(Date.now() + 24 * 60 * 60 * 1000);
      } else if (attempts >= 10) {
        lockedUntil = new Date(Date.now() + 60 * 60 * 1000);
      } else if (attempts >= 5) {
        lockedUntil = new Date(Date.now() + 15 * 60 * 1000);
      }

      try {
        await db.tenantQuery(user.hotel_id, 'UPDATE users SET failed_login_attempts = $1, locked_until = $2 WHERE id = $3', [attempts, lockedUntil, user.id]);
      } catch (dbErr) {
        return NextResponse.json({ error: 'Database Unavailable' }, { status: 500 });
      }

      return NextResponse.json({ error: 'Incorrect Password' }, { status: 401 });
    }

    if (user.mfa_enabled) {
      const jwtSecret = process.env.JWT_SECRET;
      if (!jwtSecret) {
        console.error('[MFA Challenge Configuration Error]: JWT_SECRET is missing.');
        return NextResponse.json({ error: 'Internal Server Configuration Error' }, { status: 500 });
      }

      // Generate a short-lived (5 minutes) MFA challenge token
      const token = jwt.sign(
        { sub: user.id, purpose: 'mfa_challenge' },
        jwtSecret,
        { expiresIn: '5m' }
      );

      const response = NextResponse.json({ mfa_required: true });
      
      // Set secure HTTP-only cookie with SameSite protection
      response.headers.set(
        'Set-Cookie',
        `mfa_challenge=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=300`
      );

      return response;
    }

    return NextResponse.json({ mfa_required: false });
  } catch (error) {
    console.error('[POST /api/auth/mfa/challenge Error]:', error);
    return NextResponse.json({ error: 'Internal server error.' }, { status: 500 });
  }
}
