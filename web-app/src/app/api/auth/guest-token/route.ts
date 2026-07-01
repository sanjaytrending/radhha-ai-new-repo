import { NextResponse } from 'next/server';
import { db } from '@/lib/db/client';
import jwt from 'jsonwebtoken';
import { rateLimiter } from '@/lib/security/rate-limiter';

/**
 * POST /api/auth/guest-token
 * Generates a short-lived (15 minutes) guest token for WebSocket and API access.
 * Validates that the conversation belongs to the specified hotel_id,
 * and requires proof of guest identity by validating the signature of the client's previous guest token.
 */
export async function POST(req: Request) {
  try {
    const ip = req.headers.get('x-forwarded-for') || '127.0.0.1';
    const body = await req.json().catch(() => ({}));
    const { hotel_id, conversation_id } = body;

    if (!hotel_id || !conversation_id) {
      return NextResponse.json({ error: 'hotel_id and conversation_id are required' }, { status: 400 });
    }

    // IP Rate Limiting
    const rateLimit = await rateLimiter.isRateLimited(`guest_token_ip:${ip}`, 30, 60, hotel_id, ip);
    if (rateLimit.limited) {
      return NextResponse.json({ error: 'Too Many Requests' }, { status: 429 });
    }

    const jwtSecret = process.env.JWT_SECRET;
    if (!jwtSecret) {
      console.error('[Guest Token API Error]: JWT_SECRET is not configured in the environment.');
      return NextResponse.json({ error: 'Internal Server Configuration Error' }, { status: 500 });
    }

    // Retrieve the client's previous guest token for verification (signature validation)
    let providedToken = body.guest_token;
    if (!providedToken) {
      const authHeader = req.headers.get('authorization');
      if (authHeader && authHeader.startsWith('Bearer ')) {
        providedToken = authHeader.substring(7);
      }
    }

    if (!providedToken) {
      return NextResponse.json({ error: 'Forbidden: Previous guest token is required to refresh access' }, { status: 403 });
    }

    try {
      const decoded = jwt.verify(providedToken, jwtSecret, { ignoreExpiration: true }) as {
        conversation_id?: string;
        hotel_id?: string;
        role?: string;
      };

      if (decoded.role !== 'guest' || decoded.conversation_id !== conversation_id || decoded.hotel_id !== hotel_id) {
        return NextResponse.json({ error: 'Forbidden: Token scope mismatch or invalid role claims' }, { status: 403 });
      }
    } catch {
      return NextResponse.json({ error: 'Forbidden: Invalid token signature' }, { status: 403 });
    }

    // Verify conversation exists and belongs to the hotel
    const checkQuery = `
      SELECT id FROM conversations 
      WHERE id = $1 AND hotel_id = $2
    `;
    const checkRes = await db.tenantQuery(hotel_id, checkQuery, [conversation_id, hotel_id]);

    if (checkRes.rowCount === 0) {
      return NextResponse.json({ error: 'Conversation not found or mismatch' }, { status: 404 });
    }

    // Generate guest token
    const token = jwt.sign(
      {
        sub: `guest_${conversation_id}`,
        conversation_id,
        hotel_id,
        role: 'guest',
        aud: 'websocket'
      },
      jwtSecret,
      { expiresIn: '15m' }
    );

    return NextResponse.json({
      success: true,
      token
    });
  } catch (error: any) {
    console.error('[POST Guest Token Error]:', error);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}
