import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { superAdminAuthOptions } from '@/lib/auth-super-admin';
import { db } from '@/lib/db/client';
import { writeAuditLog } from '@/lib/security/audit';

export async function POST(req: Request) {
  try {
    const session = await getServerSession(superAdminAuthOptions);
    if (!session || !session.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { role, id: userId } = session.user as any;
    if (role !== 'Super Admin') {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const body = await req.json().catch(() => ({}));
    const { 
      hotelId, 
      action, 
      planId, 
      planType, 
      days, 
      maxRoomsOverride, 
      maxStaffOverride, 
      maxAiTokensOverride, 
      maxWhatsappMessagesOverride, 
      maxStorageBytesOverride,
      logoUrl, 
      brandColor, 
      timezone,
      reason = 'System administration'
    } = body;

    if (!hotelId || !action) {
      return NextResponse.json({ error: 'Missing hotelId or action' }, { status: 400 });
    }

    const ipAddress = req.headers.get('x-forwarded-for') || '127.0.0.1';
    const userAgent = req.headers.get('user-agent') || 'Unknown';

    // 1. Fetch previous hotel state
    const prevHotelRes = await db.query(
      'SELECT name, status, logo_url, brand_color, timezone FROM hotels WHERE id = $1',
      [hotelId]
    );
    if (!prevHotelRes.rowCount || prevHotelRes.rowCount === 0) {
      return NextResponse.json({ error: 'Hotel not found' }, { status: 404 });
    }
    const prevHotel = prevHotelRes.rows[0];

    // Fetch previous subscription state
    const prevSubRes = await db.query(
      `SELECT plan_type, current_period_end, trial_ends_at, plan_id,
              max_rooms_override, max_staff_override, max_ai_tokens_override, 
              max_whatsapp_messages_override, max_storage_bytes_override 
       FROM subscriptions WHERE hotel_id = $1`,
      [hotelId]
    );
    const prevSub = prevSubRes.rowCount && prevSubRes.rowCount > 0 ? prevSubRes.rows[0] : null;

    let auditMeta: Record<string, any> = {
      reason,
      previous: {},
      new: {}
    };

    const client = await db.getClient();
    try {
      await client.query('BEGIN');

      if (action === 'activate' || action === 'suspend' || action === 'archive' || action === 'restore') {
        let newStatus = 'active';
        if (action === 'suspend') newStatus = 'suspended';
        if (action === 'archive') newStatus = 'archived';

        await client.query(
          'UPDATE hotels SET status = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2',
          [newStatus, hotelId]
        );

        auditMeta.previous = { status: prevHotel.status };
        auditMeta.new = { status: newStatus };

        writeAuditLog(
          userId,
          hotelId,
          `${action}_hotel`,
          'hotels',
          hotelId,
          null,
          ipAddress,
          userAgent,
          auditMeta
        );
      } 
      
      else if (action === 'update-branding') {
        const logo = logoUrl !== undefined ? logoUrl : prevHotel.logo_url;
        const color = brandColor !== undefined ? brandColor : prevHotel.brand_color;
        const zone = timezone !== undefined ? timezone : prevHotel.timezone;

        await client.query(
          'UPDATE hotels SET logo_url = $1, brand_color = $2, timezone = $3, updated_at = CURRENT_TIMESTAMP WHERE id = $4',
          [logo, color, zone, hotelId]
        );

        auditMeta.previous = { logo_url: prevHotel.logo_url, brand_color: prevHotel.brand_color, timezone: prevHotel.timezone };
        auditMeta.new = { logo_url: logo, brand_color: color, timezone: zone };

        writeAuditLog(
          userId,
          hotelId,
          'update_branding',
          'hotels',
          hotelId,
          null,
          ipAddress,
          userAgent,
          auditMeta
        );
      } 
      
      else if (action === 'upgrade' || action === 'downgrade') {
        if (!planId || !planType) {
          throw new Error('planId and planType are required for plan change');
        }

        // Clean override columns on plan upgrade/downgrade to avoid stale custom values
        await client.query(
          `UPDATE subscriptions 
           SET plan_id = $1, plan_type = $2, status = 'active', 
               max_rooms_override = NULL, max_staff_override = NULL, 
               max_ai_tokens_override = NULL, max_whatsapp_messages_override = NULL, 
               max_storage_bytes_override = NULL, current_period_start = CURRENT_TIMESTAMP,
               updated_at = CURRENT_TIMESTAMP 
           WHERE hotel_id = $3`,
          [planId, planType, hotelId]
        );

        auditMeta.previous = prevSub ? { plan_type: prevSub.plan_type, plan_id: prevSub.plan_id } : {};
        auditMeta.new = { plan_type: planType, plan_id: planId };

        writeAuditLog(
          userId,
          hotelId,
          `${action}_plan`,
          'subscriptions',
          hotelId,
          null,
          ipAddress,
          userAgent,
          auditMeta
        );
      } 
      
      else if (action === 'extend') {
        const extendDays = parseInt(days || '30', 10);
        if (isNaN(extendDays) || extendDays <= 0) {
          throw new Error('Invalid extend days');
        }

        // Shift period end forward
        await client.query(
          `UPDATE subscriptions 
           SET current_period_end = current_period_end + ($1 * INTERVAL '1 day'),
               trial_ends_at = CASE WHEN plan_type = 'trial' THEN trial_ends_at + ($1 * INTERVAL '1 day') ELSE trial_ends_at END,
               status = 'active',
               updated_at = CURRENT_TIMESTAMP 
           WHERE hotel_id = $2`,
          [extendDays, hotelId]
        );

        auditMeta.previous = prevSub ? { current_period_end: prevSub.current_period_end } : {};
        auditMeta.new = { extended_days: extendDays };

        writeAuditLog(
          userId,
          hotelId,
          'extend_subscription',
          'subscriptions',
          hotelId,
          null,
          ipAddress,
          userAgent,
          auditMeta
        );
      } 
      
      else if (action === 'change-limits') {
        // Update plan custom overrides
        await client.query(
          `UPDATE subscriptions 
           SET max_rooms_override = $1, 
               max_staff_override = $2, 
               max_ai_tokens_override = $3, 
               max_whatsapp_messages_override = $4, 
               max_storage_bytes_override = $5,
               updated_at = CURRENT_TIMESTAMP 
           WHERE hotel_id = $6`,
          [
            maxRoomsOverride !== undefined ? maxRoomsOverride : (prevSub ? prevSub.max_rooms_override : null),
            maxStaffOverride !== undefined ? maxStaffOverride : (prevSub ? prevSub.max_staff_override : null),
            maxAiTokensOverride !== undefined ? maxAiTokensOverride : (prevSub ? prevSub.max_ai_tokens_override : null),
            maxWhatsappMessagesOverride !== undefined ? maxWhatsappMessagesOverride : (prevSub ? prevSub.max_whatsapp_messages_override : null),
            maxStorageBytesOverride !== undefined ? maxStorageBytesOverride : (prevSub ? prevSub.max_storage_bytes_override : null),
            hotelId
          ]
        );

        auditMeta.previous = prevSub ? {
          max_rooms_override: prevSub.max_rooms_override,
          max_staff_override: prevSub.max_staff_override,
          max_ai_tokens_override: prevSub.max_ai_tokens_override,
          max_whatsapp_messages_override: prevSub.max_whatsapp_messages_override,
          max_storage_bytes_override: prevSub.max_storage_bytes_override
        } : {};

        auditMeta.new = {
          max_rooms_override: maxRoomsOverride,
          max_staff_override: maxStaffOverride,
          max_ai_tokens_override: maxAiTokensOverride,
          max_whatsapp_messages_override: maxWhatsappMessagesOverride,
          max_storage_bytes_override: maxStorageBytesOverride
        };

        writeAuditLog(
          userId,
          hotelId,
          'change_limits',
          'subscriptions',
          hotelId,
          null,
          ipAddress,
          userAgent,
          auditMeta
        );
      } 
      
      else if (action === 'reset-usage') {
        // RESET USAGE: Update subscription period start to create a new billing cycle without deleting history
        await client.query(
          `UPDATE subscriptions 
           SET current_period_start = CURRENT_TIMESTAMP,
               current_period_end = CURRENT_TIMESTAMP + INTERVAL '30 days',
               updated_at = CURRENT_TIMESTAMP 
           WHERE hotel_id = $1`,
          [hotelId]
        );

        auditMeta.previous = prevSub ? { current_period_start: prevSub.current_period_start } : {};
        auditMeta.new = { current_period_start: new Date() };

        writeAuditLog(
          userId,
          hotelId,
          'reset_usage',
          'subscriptions',
          hotelId,
          null,
          ipAddress,
          userAgent,
          auditMeta
        );
      } 
      
      else {
        throw new Error(`Unsupported action: ${action}`);
      }

      await client.query('COMMIT');
    } catch (innerErr: any) {
      await client.query('ROLLBACK').catch(() => {});
      throw innerErr;
    } finally {
      client.release();
    }

    return NextResponse.json({ success: true, message: `Action ${action} executed successfully` });
  } catch (error: any) {
    console.error('[POST Super Admin Action Error]:', error.message);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}
