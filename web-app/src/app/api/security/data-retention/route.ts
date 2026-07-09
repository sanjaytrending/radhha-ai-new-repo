import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import {
  getDataRetentionPolicy,
  applyRetentionPolicy,
  getDataRetentionStats,
} from '@/lib/security/data-retention';
import { db } from '@/lib/db/client';

const ADMIN_ROLES = ['Hotel Admin', 'Super Admin'];

export async function GET(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !session.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { hotel_id: sessionHotelId, role: userRole } = session.user as any;
    if (!ADMIN_ROLES.includes(userRole)) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const { searchParams } = new URL(req.url);
    const hotelId = searchParams.get('hotel_id') || sessionHotelId;

    const [policy, stats] = await Promise.all([
      getDataRetentionPolicy(hotelId),
      getDataRetentionStats(hotelId),
    ]);

    return NextResponse.json({ success: true, policy, stats });
  } catch (error: any) {
    console.error('[GET Data Retention Error]:', error);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !session.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { hotel_id: sessionHotelId, role: userRole } = session.user as any;
    if (!ADMIN_ROLES.includes(userRole)) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const { searchParams } = new URL(req.url);
    const hotelId = searchParams.get('hotel_id') || sessionHotelId;

    const results = await applyRetentionPolicy(hotelId);

    return NextResponse.json({ success: true, message: 'Retention policy applied', results });
  } catch (error: any) {
    console.error('[POST Apply Retention Error]:', error);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}

export async function PUT(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !session.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { hotel_id: sessionHotelId, role: userRole, id: userId } = session.user as any;
    if (!ADMIN_ROLES.includes(userRole)) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const body = await req.json();
    const {
      hotel_id,
      message_retention_days,
      guest_anonymize_days,
      audit_log_retention_days,
      conversation_archive_days,
    } = body;

    const hotelId = hotel_id || sessionHotelId;

    const existingRes = await db.tenantQuery(
      hotelId,
      `SELECT settings FROM hotels WHERE id = $1`,
      [hotelId]
    );
    if (existingRes.rows.length === 0) {
      return NextResponse.json({ error: 'Hotel not found' }, { status: 404 });
    }

    const currentSettings = typeof existingRes.rows[0].settings === 'string'
      ? JSON.parse(existingRes.rows[0].settings)
      : (existingRes.rows[0].settings || {});

    const currentRetention = currentSettings.data_retention || {};

    const updatedRetention = {
      ...currentRetention,
      ...(message_retention_days !== undefined ? { message_retention_days } : {}),
      ...(guest_anonymize_days !== undefined ? { guest_anonymize_days } : {}),
      ...(audit_log_retention_days !== undefined ? { audit_log_retention_days } : {}),
      ...(conversation_archive_days !== undefined ? { conversation_archive_days } : {}),
    };

    await db.tenantQuery(
      hotelId,
      `UPDATE hotels SET settings = COALESCE(settings, '{}'::jsonb) || $1 WHERE id = $2`,
      [JSON.stringify({ data_retention: updatedRetention }), hotelId]
    );

    return NextResponse.json({ success: true, message: 'Retention settings updated' });
  } catch (error: any) {
    console.error('[PUT Data Retention Error]:', error);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}
