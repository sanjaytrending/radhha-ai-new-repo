import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '../../auth/[...nextauth]/route';
import { db } from '@/lib/db/client';
import { encryptCredential } from '@/lib/utils/crypto';

const ADMIN_ROLES = ['Hotel Admin', 'Super Admin'];


/**
 * GET: Lists all registered WhatsApp accounts for a hotel (with masked sensitive credentials).
 */
export async function GET(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !session.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { hotel_id: hotelId, role: userRole } = session.user as any;
    if (!ADMIN_ROLES.includes(userRole)) {
      return NextResponse.json({ error: 'Forbidden: Admin access required.' }, { status: 403 });
    }

    const query = `
      SELECT id, hotel_id, phone_number_id, waba_id, phone_number, display_name, verify_token, access_token, is_active, created_at
      FROM whatsapp_accounts
      WHERE hotel_id = $1
      ORDER BY created_at DESC
    `;
    const result = await db.query(query, [hotelId]);

    // Mask sensitive credentials before returning to client dashboard
    const maskedAccounts = result.rows.map((acc: any) => ({
      ...acc,
      verify_token: '••••••••',
      access_token: acc.access_token ? `EAAG••••${acc.access_token.substring(acc.access_token.length - 8)}` : null,
    }));

    return NextResponse.json({
      success: true,
      accounts: maskedAccounts,
    });

  } catch (error: any) {
    console.error('[GET Accounts Error]:', error);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}

/**
 * POST: Registers or updates a WhatsApp account for a hotel.
 * Encrypts verify_token and access_token before writing to the database.
 */
export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !session.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { hotel_id: sessionHotelId, role: userRole } = session.user as any;
    if (!ADMIN_ROLES.includes(userRole)) {
      return NextResponse.json({ error: 'Forbidden: Admin access required.' }, { status: 403 });
    }

    const body = await req.json();
    const {
      phone_number_id,
      waba_id,
      phone_number,
      display_name,
      verify_token,
      access_token,
      is_active,
    } = body;

    // Enforce hotel_id from active session
    const hotel_id = sessionHotelId;

    if (!phone_number_id || !phone_number || !verify_token || !access_token) {
      return NextResponse.json(
        { error: 'Bad Request: Missing phone_number_id, phone_number, verify_token, or access_token' },
        { status: 400 }
      );
    }

    // Encrypt sensitive Meta API credentials using AES-256-GCM
    const encryptedVerifyToken = encryptCredential(verify_token);
    const encryptedAccessToken = encryptCredential(access_token);

    const query = `
      INSERT INTO whatsapp_accounts (
        hotel_id, phone_number_id, waba_id, phone_number, display_name, verify_token, access_token, is_active
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
      ON CONFLICT (phone_number_id) 
      DO UPDATE SET 
        waba_id = EXCLUDED.waba_id,
        phone_number = EXCLUDED.phone_number,
        display_name = EXCLUDED.display_name,
        verify_token = EXCLUDED.verify_token,
        access_token = EXCLUDED.access_token,
        is_active = EXCLUDED.is_active
      RETURNING id, phone_number_id, phone_number, display_name
    `;

    const result = await db.query(query, [
      hotel_id,
      phone_number_id,
      waba_id || null,
      phone_number,
      display_name || null,
      encryptedVerifyToken,
      encryptedAccessToken,
      is_active !== undefined ? is_active : true,
    ]);

    return NextResponse.json({
      success: true,
      account: result.rows[0],
    });

  } catch (error: any) {
    console.error('[POST Register Account Error]:', error);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}

