import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '../../auth/[...nextauth]/route';
import { db } from '@/lib/db/client';
import { 
  updateConversationMode, 
  logHandoverEvent, 
  adjustStaffConversationCount, 
  transferConversationOwnership 
} from '@/lib/db';
import { relaySocketEvent } from '@/lib/socket/relay';
import { writeAuditLog } from '@/lib/security/audit';
import { notifyTakeover } from '@/lib/notifications';

export async function POST(req: Request) {
  try {
    // --- Authentication: require valid JWT session ---
    const session = await getServerSession(authOptions);
    if (!session || !session.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const ipAddress = req.headers.get('x-forwarded-for') || '0.0.0.0';

    // Extract identity from verified JWT — NOT from request body
    const staff_id = (session.user as any).id;
    const user_role = (session.user as any).role as string;
    const sessionHotelId = (session.user as any).hotel_id as string;

    const {
      hotel_id,
      conversation_id,
      action, // 'takeover' | 'return_to_ai' | 'transfer'
      target_staff_id, // optional, for transfers
      reason = 'manual_takeover',
    } = await req.json();

    if (!hotel_id || !conversation_id || !action) {
      return NextResponse.json({ error: 'Bad Request: Missing parameters' }, { status: 400 });
    }

    // --- Tenant isolation: hotel_id must match the session's hotel_id ---
    if (user_role !== 'Super Admin' && hotel_id !== sessionHotelId) {
      return NextResponse.json({ error: 'Forbidden: Cross-tenant access denied.' }, { status: 403 });
    }

    const pgClient = await db.getClient();
    let currentLockOwner: string | null = null;
    let responderMode = 'ai';
    let guestName = 'Guest';

    try {
      await pgClient.query('BEGIN');
      await pgClient.query(`SELECT set_config('app.current_hotel_id', $1, true)`, [hotel_id]);

      // Query current lock status
      const lockQuery = `
        SELECT c.assigned_staff_id, c.responder_mode, g.name as guest_name
        FROM conversations c
        JOIN guests g ON c.guest_id = g.id
        WHERE c.id = $1 AND c.hotel_id = $2
      `;
      const lockRes = await pgClient.query(lockQuery, [conversation_id, hotel_id]);

      if (lockRes.rowCount === 0) {
        await pgClient.query('COMMIT');
        return NextResponse.json({ error: 'Conversation not found' }, { status: 404 });
      }

      currentLockOwner = lockRes.rows[0].assigned_staff_id;
      responderMode = lockRes.rows[0].responder_mode;
      guestName = lockRes.rows[0].guest_name || 'Guest';

      await pgClient.query('COMMIT');
    } catch (e) {
      await pgClient.query('ROLLBACK');
      throw e;
    } finally {
      pgClient.release();
    }

    // --- Action Handler 1: Staff Takeover ---
    if (action === 'takeover') {
      if (currentLockOwner && currentLockOwner !== staff_id) {
        // Enforce conversation ownership locking
        const isManager = user_role === 'Manager' || user_role === 'Hotel Admin' || user_role === 'Super Admin';
        
        if (!isManager) {
          return NextResponse.json(
            { 
              error: 'Conflict: This conversation is currently locked by another receptionist.',
              locked_by: currentLockOwner
            }, 
            { status: 409 }
          );
        }
        
        // Manager Override allowed - release legacy staff counter before override
        console.log(`[Takeover Manager Override] User ${staff_id} overriding legacy owner ${currentLockOwner}`);
        await adjustStaffConversationCount(currentLockOwner, -1);
      }

      // If we are already in human responder mode and we own the lock, no-op
      if (responderMode === 'human' && currentLockOwner === staff_id) {
        return NextResponse.json({ success: true, message: 'Already locked by you' });
      }

      // Update state and active workloads
      await updateConversationMode(conversation_id, 'human', staff_id);
      
      // Increment new owner counter
      if (currentLockOwner !== staff_id) {
        await adjustStaffConversationCount(staff_id, 1);
      }

      // Log takeover event in handover_logs
      await logHandoverEvent(conversation_id, staff_id, 'takeover', reason);

      // Trigger takeover notification
      await notifyTakeover(hotel_id, session.user?.name || 'Staff', conversation_id, guestName);

      // Broadcast changes to hotel dashboard room
      await relaySocketEvent(hotel_id, 'takeover', {
        conversation_id,
        responder_mode: 'human',
        assigned_staff_id: staff_id,
        reason
      });

      return NextResponse.json({
        success: true,
        responder_mode: 'human',
        assigned_staff_id: staff_id
      });
    }

    // --- Action Handler 2: Return to AI ---
    if (action === 'return_to_ai') {
      if (responderMode === 'ai') {
        return NextResponse.json({ success: true, message: 'Conversation already managed by AI' });
      }

      // Update state
      await updateConversationMode(conversation_id, 'ai', null);

      // Decrement counter for the staff who was assigned
      const ownerToRelease = currentLockOwner || staff_id;
      await adjustStaffConversationCount(ownerToRelease, -1);

      // Log handover event (handles duration calculations internally)
      await logHandoverEvent(conversation_id, staff_id, 'return_to_ai', reason);

      // Broadcast changes
      await relaySocketEvent(hotel_id, 'takeover', {
        conversation_id,
        responder_mode: 'ai',
        assigned_staff_id: null,
        reason
      });

      return NextResponse.json({
        success: true,
        responder_mode: 'ai',
        assigned_staff_id: null
      });
    }

    // --- Action Handler 3: Staff to Staff Transfer ---
    if (action === 'transfer') {
      if (!target_staff_id) {
        return NextResponse.json({ error: 'Bad Request: target_staff_id is required for transfers' }, { status: 400 });
      }

      const activeOwner = currentLockOwner || staff_id;
      
      // Execute Transfer in Transaction
      await transferConversationOwnership(conversation_id, activeOwner, target_staff_id, reason);

      // Broadcast transfer update
      await relaySocketEvent(hotel_id, 'takeover', {
        conversation_id,
        responder_mode: 'human',
        assigned_staff_id: target_staff_id,
        transferred_from: activeOwner,
        reason
      });

      return NextResponse.json({
        success: true,
        responder_mode: 'human',
        assigned_staff_id: target_staff_id
      });
    }

    return NextResponse.json({ error: 'Bad Request: Invalid action' }, { status: 400 });

  } catch (error) {
    console.error('[POST Takeover API Error]:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Internal Server Error' },
      { status: 500 }
    );
  }
}
