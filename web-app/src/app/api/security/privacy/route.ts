import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { db } from '@/lib/db/client';
import { getDataRetentionPolicy } from '@/lib/security/data-retention';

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

    const policy = await getDataRetentionPolicy(hotelId);

    return NextResponse.json({
      success: true,
      privacy: {
        data_sharing_consent: policy.data_sharing_consent,
        marketing_opt_in: policy.marketing_opt_in,
        privacy_policy_version: policy.privacy_policy_version,
        data_retention: {
          message_retention_days: policy.message_retention_days,
          guest_anonymize_days: policy.guest_anonymize_days,
          audit_log_retention_days: policy.audit_log_retention_days,
          conversation_archive_days: policy.conversation_archive_days,
        },
      },
    });
  } catch (error: any) {
    console.error('[GET Privacy Settings Error]:', error);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}

export async function PUT(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !session.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { hotel_id: sessionHotelId, role: userRole } = session.user as any;
    if (!ADMIN_ROLES.includes(userRole)) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const body = await req.json();
    const {
      hotel_id,
      data_sharing_consent,
      marketing_opt_in,
      privacy_policy_version,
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
      ...(data_sharing_consent !== undefined ? { data_sharing_consent } : {}),
      ...(marketing_opt_in !== undefined ? { marketing_opt_in } : {}),
      ...(privacy_policy_version !== undefined ? { privacy_policy_version } : {}),
    };

    await db.tenantQuery(
      hotelId,
      `UPDATE hotels SET settings = COALESCE(settings, '{}'::jsonb) || $1 WHERE id = $2`,
      [JSON.stringify({ data_retention: updatedRetention }), hotelId]
    );

    return NextResponse.json({ success: true, message: 'Privacy settings updated' });
  } catch (error: any) {
    console.error('[PUT Privacy Settings Error]:', error);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}
