import { NextResponse } from 'next/server';
import { db } from '@/lib/db/client';
import { updateConversationMode, logHandoverEvent, adjustStaffConversationCount } from '@/lib/db';
import { relaySocketEvent } from '@/lib/socket/relay';

// Inactivity threshold: 15 minutes
const INACTIVITY_THRESHOLD_MINUTES = 15;

export async function POST(req: Request) {
  try {
    // Mandatory cron/internal auth — fail closed. This endpoint performs
    // cross-tenant state changes (handover reverts, message inserts, WhatsApp
    // sends), so it must never run unauthenticated. Accept either the Vercel
    // Cron bearer (CRON_SECRET) or the internal service secret.
    const authHeader = req.headers.get('authorization') || '';
    const internalSecret = req.headers.get('x-internal-secret') || '';
    const cronSecret = process.env.CRON_SECRET;
    const expectedInternal = process.env.INTERNAL_API_SECRET;

    const isCronAuth = !!cronSecret && authHeader === `Bearer ${cronSecret}`;
    const isInternalAuth = !!expectedInternal &&
      (internalSecret === expectedInternal || authHeader === expectedInternal);

    if (!isCronAuth && !isInternalAuth) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Find conversations owned by humans with no activity (updated_at) for more than 15 minutes
    const query = `
      SELECT id, hotel_id, assigned_staff_id, updated_at
      FROM conversations
      WHERE responder_mode = 'human'
        AND status IN ('human_handling', 'waiting_for_staff')
        AND updated_at < CURRENT_TIMESTAMP - CAST($1 || ' MINUTE' AS INTERVAL)
    `;

    const result = await db.query(query, [INACTIVITY_THRESHOLD_MINUTES]);
    const timedOutConversations = result.rows;

    console.log(`[RAG Inactivity Cron] Detected ${timedOutConversations.length} timed-out human-owned conversations.`);

    for (const conv of timedOutConversations) {
      const convId = conv.id;
      const hotelId = conv.hotel_id;
      const ownerStaffId = conv.assigned_staff_id;

      // Automated handover state transition: Auto-return to AI
      await updateConversationMode(convId, 'ai', null);

      if (ownerStaffId) {
        // Release staff active workload
        await adjustStaffConversationCount(ownerStaffId, -1);
      }

      // Log handover event (marks the duration of the staff's handling session)
      await logHandoverEvent(
        convId,
        null, // System action
        'return_to_ai',
        'manual_takeover' // Resolved as timeout revert
      );

      // Save system message indicating auto-revert (seamless guest experience)
      const systemMessage = "I'm still here to help! Radha AI has stepped back in to assist you.";
      await db.tenantQuery(
        hotelId,
        `INSERT INTO messages (conversation_id, sender_type, sender_name, message, delivery_status)
         VALUES ($1, 'ai', 'Radha AI', $2, 'sent')`,
        [convId, systemMessage]
      );

      // Broadcast changes to hotel dashboard
      await relaySocketEvent(hotelId, 'takeover', {
        conversation_id: convId,
        responder_mode: 'ai',
        assigned_staff_id: null,
        timeout_revert: true
      });

      // Send the auto-revert message event to dashboard
      const lastMsgRes = await db.tenantQuery(
        hotelId,
        'SELECT * FROM messages WHERE conversation_id = $1 ORDER BY timestamp DESC LIMIT 1',
        [convId]
      );
      if (lastMsgRes.rowCount && lastMsgRes.rowCount > 0) {
        await relaySocketEvent(hotelId, 'new_message', {
          conversation_id: convId,
          message: lastMsgRes.rows[0]
        });
      }
    }

    return NextResponse.json({
      success: true,
      processed_count: timedOutConversations.length
    });

  } catch (error) {
    console.error('[Inactivity check cron error]:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Internal Server Error' },
      { status: 500 }
    );
  }
}
