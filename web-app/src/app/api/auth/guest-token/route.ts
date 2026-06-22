import { NextResponse } from 'next/server';
import { db } from '@/lib/db/client';
import jwt from 'jsonwebtoken';

/**
 * POST /api/auth/guest-token
 * Generates a short-lived (15 minutes) guest token for WebSocket and API access.
 * Validates that the conversation belongs to the specified hotel_id.
 */
export async function POST(req: Request) {
  try {
    const { hotel_id, conversation_id } = await req.json().catch(() => ({}));

    if (!hotel_id || !conversation_id) {
      return NextResponse.json({ error: 'hotel_id and conversation_id are required' }, { status: 400 });
    }

    // Verify conversation exists and belongs to the hotel
    const checkQuery = `
      SELECT id FROM conversations 
      WHERE id = $1 AND hotel_id = $2
    `;
    const checkRes = await db.query(checkQuery, [conversation_id, hotel_id]);

    if (checkRes.rowCount === 0) {
      return NextResponse.json({ error: 'Conversation not found or mismatch' }, { status: 404 });
    }

    const jwtSecret = process.env.JWT_SECRET;
    if (!jwtSecret) {
      console.error('[Guest Token API Error]: JWT_SECRET is not configured in the environment.');
      return NextResponse.json({ error: 'Internal Server Configuration Error' }, { status: 500 });
    }

    // Generate guest token
    const token = jwt.sign(
      {
        sub: `guest_${conversation_id}`,
        conversation_id,
        hotel_id,
        role: 'guest'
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
