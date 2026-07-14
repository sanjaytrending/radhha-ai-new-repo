import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { superAdminAuthOptions } from '@/lib/auth-super-admin';
import { db } from '@/lib/db/client';
import { sendEmail } from '@/lib/email/email';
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
    const { action, hotelId, title, message, channel = ['dashboard'] } = body;

    const ipAddress = req.headers.get('x-forwarded-for') || '127.0.0.1';
    const userAgent = req.headers.get('user-agent') || 'Unknown';

    if (action === 'send-manual') {
      if (!hotelId || !title || !message) {
        return NextResponse.json({ error: 'Missing hotelId, title or message' }, { status: 400 });
      }

      const sentChannels: string[] = [];

      // 1. Dashboard
      if (channel.includes('dashboard')) {
        await db.query(
          `INSERT INTO notifications (hotel_id, title, message, type)
           VALUES ($1, $2, $3, 'info')`,
          [hotelId, title, message]
        );
        sentChannels.push('dashboard');
      }

      // 2. Email
      if (channel.includes('email')) {
        const adminRes = await db.query(
          `SELECT email, name FROM users WHERE hotel_id = $1 AND role = 'Hotel Admin' ORDER BY created_at ASC LIMIT 1`,
          [hotelId]
        );
        if (adminRes.rowCount && adminRes.rowCount > 0) {
          const admin = adminRes.rows[0];
          await sendEmail(hotelId, {
            to: admin.email,
            subject: `[Radha AI Portal Notification] ${title}`,
            html: `<p>Dear ${admin.name},</p><p>${message}</p>`
          }).catch(err => console.error('Manual email alert failed:', err.message));
          sentChannels.push('email');
        }
      }

      // 3. WhatsApp (Mock Log representation)
      if (channel.includes('whatsapp')) {
        console.log(`[WhatsApp Alert MOCK] Send to Hotel ID ${hotelId}: ${title} - ${message}`);
        sentChannels.push('whatsapp');
      }

      writeAuditLog(
        userId,
        hotelId,
        'send_notification',
        'notifications',
        hotelId,
        null,
        ipAddress,
        userAgent,
        { title, message, channels: sentChannels }
      );

      return NextResponse.json({ success: true, message: `Notification dispatched via: ${sentChannels.join(', ')}` });
    } 
    
    else if (action === 'check-limits') {
      // Automatic Limit Checking and alert dispatching logic
      const activeHotelsRes = await db.query(
        `SELECT h.id, h.name, s.plan_type, s.current_period_end, s.trial_ends_at,
                p.max_rooms, p.max_staff, p.max_ai_tokens, p.max_whatsapp_messages, p.max_storage_bytes,
                COALESCE(s.max_rooms_override, p.max_rooms) as limit_rooms,
                COALESCE(s.max_staff_override, p.max_staff) as limit_staff,
                COALESCE(s.max_ai_tokens_override, p.max_ai_tokens) as limit_ai,
                COALESCE(s.max_whatsapp_messages_override, p.max_whatsapp_messages) as limit_whatsapp,
                COALESCE(s.max_storage_bytes_override, p.max_storage_bytes) as limit_storage,
                COALESCE(s.current_period_start, h.created_at) as current_period_start
         FROM hotels h
         JOIN subscriptions s ON h.id = s.hotel_id
         JOIN plans p ON s.plan_id = p.id
         WHERE h.status = 'active'`
      );

      const alertReport = [];

      for (const hotel of activeHotelsRes.rows) {
        // Fetch storage used
        const storageRes = await db.query(
          `SELECT COALESCE(SUM(file_size_bytes), 0)::BIGINT as used FROM knowledge_documents WHERE hotel_id = $1`,
          [hotel.id]
        );
        const storageUsed = parseInt(storageRes.rows[0].used, 10);

        // Fetch AI tokens used
        const aiRes = await db.query(
          `SELECT COALESCE(SUM(prompt_tokens + completion_tokens), 0)::BIGINT as used 
           FROM ai_token_logs WHERE hotel_id = $1 AND created_at >= $2`,
          [hotel.id, hotel.current_period_start]
        );
        const aiUsed = parseInt(aiRes.rows[0].used, 10);

        // Fetch WhatsApp messages used
        const waRes = await db.query(
          `SELECT COUNT(*)::BIGINT as used 
           FROM whatsapp_message_costs WHERE hotel_id = $1 AND timestamp >= $2`,
          [hotel.id, hotel.current_period_start]
        );
        const waUsed = parseInt(waRes.rows[0].used, 10);

        const checkTime = new Date();
        const periodEnd = new Date(hotel.current_period_end);
        const diffMs = periodEnd.getTime() - checkTime.getTime();
        const diffDays = Math.ceil(diffMs / (1000 * 60 * 60 * 24));

        let triggered = false;
        let reasons = [];

        // Expiry alerts: 30, 15, 7, 3, 1 days or expired
        if ([30, 15, 7, 3, 1].includes(diffDays)) {
          triggered = true;
          reasons.push(`Subscription ending in ${diffDays} days`);
          await db.query(
            `INSERT INTO notifications (hotel_id, title, message, type)
             VALUES ($1, 'Subscription Ending Soon', $2, 'warning')`,
            [hotel.id, `Your Radha AI subscription will renew or expire in ${diffDays} days.`]
          );
        } else if (diffDays <= 0) {
          triggered = true;
          reasons.push('Subscription expired');
          await db.query(
            `INSERT INTO notifications (hotel_id, title, message, type)
             VALUES ($1, 'Subscription Expired', 'Your subscription period has ended. Access is limited.', 'error')`,
            [hotel.id]
          );
        }

        // Storage Alert (90%)
        if (storageUsed >= 0.9 * hotel.limit_storage) {
          triggered = true;
          reasons.push('Storage limit threshold exceeded (>= 90%)');
          await db.query(
            `INSERT INTO notifications (hotel_id, title, message, type)
             VALUES ($1, 'Storage Limit Warning', 'Your hotel storage has exceeded 90% capacity. Clear out old files or upgrade.', 'warning')`,
            [hotel.id]
          );
        }

        // AI Limit Alert (90%)
        if (aiUsed >= 0.9 * hotel.limit_ai) {
          triggered = true;
          reasons.push('AI Token limit threshold exceeded (>= 90%)');
          await db.query(
            `INSERT INTO notifications (hotel_id, title, message, type)
             VALUES ($1, 'AI Token Warning', 'You have used over 90% of your AI token allowance for the month.', 'warning')`,
            [hotel.id]
          );
        }

        // WhatsApp Limit Alert (90%)
        if (waUsed >= 0.9 * hotel.limit_whatsapp) {
          triggered = true;
          reasons.push('WhatsApp Message limit threshold exceeded (>= 90%)');
          await db.query(
            `INSERT INTO notifications (hotel_id, title, message, type)
             VALUES ($1, 'WhatsApp Message Warning', 'You have used over 90% of your monthly WhatsApp message allowance.', 'warning')`,
            [hotel.id]
          );
        }

        if (triggered) {
          alertReport.push({
            hotelName: hotel.name,
            hotelId: hotel.id,
            reasons
          });
        }
      }

      writeAuditLog(
        userId,
        hotelId || userId, // Scope to admin if no single hotelId
        'check_limits_cron',
        'cron',
        userId,
        null,
        ipAddress,
        userAgent,
        { hotelsAlerted: alertReport.length, details: alertReport }
      );

      return NextResponse.json({
        success: true,
        alertsSentCount: alertReport.length,
        details: alertReport
      });
    } 
    
    else {
      return NextResponse.json({ error: `Unsupported action: ${action}` }, { status: 400 });
    }
  } catch (error: any) {
    console.error('[POST Notifications Error]:', error.message);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}
