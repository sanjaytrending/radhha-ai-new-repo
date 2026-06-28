import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import jwt from 'jsonwebtoken';
import { authOptions } from '@/lib/auth';

export async function GET() {
  try {
    // 1. Retrieve the active NextAuth session context
    const session = await getServerSession(authOptions);
    if (!session || !session.user) {
      return NextResponse.json({ error: 'Unauthorized: Authenticated session required.' }, { status: 401 });
    }

    const userId = (session.user as any).id;
    const userRole = (session.user as any).role;
    const hotelId = (session.user as any).hotel_id;

    if (!userId || !hotelId) {
      return NextResponse.json({ error: 'Unauthorized: Session context is incomplete.' }, { status: 401 });
    }

    const jwtSecret = process.env.JWT_SECRET;
    if (!jwtSecret) {
      console.error('[Socket Token JWT Error]: JWT_SECRET is not configured in the environment.');
      return NextResponse.json({ error: 'Internal Server Configuration Error' }, { status: 500 });
    }

    // 2. Generate short-lived WebSocket JWT (5-minute expiration window)
    // The 'aud' claim ensures tokens issued for WebSocket access cannot be reused
    // for any other JWT-authenticated service.
    const tokenPayload = {
      sub: userId,
      role: userRole,
      hotel_id: hotelId,
      aud: 'websocket'
    };

    const socketToken = jwt.sign(tokenPayload, jwtSecret, { expiresIn: '5m' });

    return NextResponse.json({
      success: true,
      token: socketToken
    });

  } catch (err: any) {
    console.error('[GET Socket Token API Error]:', err);
    return NextResponse.json({ error: err.message || 'Internal Server Error' }, { status: 500 });
  }
}
