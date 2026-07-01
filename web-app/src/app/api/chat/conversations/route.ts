import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { db } from '@/lib/db/client';

export async function GET(req: Request) {
  try {
    // 1. Authenticate Session
    const session = await getServerSession(authOptions);
    if (!session?.user) {
      return NextResponse.json(
        {
          success: false,
          error: {
            code: 'UNAUTHORIZED',
            message: 'Authentication required'
          }
        },
        { status: 401 }
      );
    }

    const userHotelId = (session.user as any).hotel_id;
    const userRole = (session.user as any).role;

    const { searchParams } = new URL(req.url);
    const hotelId = searchParams.get('hotel_id');

    if (!hotelId) {
      return NextResponse.json(
        {
          success: false,
          error: {
            code: 'BAD_REQUEST',
            message: 'hotel_id is required'
          }
        },
        { status: 400 }
      );
    }

    // 2. Enforce Tenant Isolation (Cross-Tenant Access Prevention)
    if (userRole !== 'Super Admin' && userHotelId !== hotelId) {
      return NextResponse.json(
        {
          success: false,
          error: {
            code: 'FORBIDDEN',
            message: 'Access denied: cross-tenant access is prohibited'
          }
        },
        { status: 403 }
      );
    }

    // Fetch conversations, joining with guest details and ordering by last update
    const query = `
      SELECT 
        c.id, 
        c.hotel_id, 
        c.guest_id, 
        c.responder_mode, 
        c.status,
        c.escalation_status, 
        c.escalation_reason, 
        c.assigned_staff_id, 
        c.platform, 
        c.created_at, 
        c.updated_at,
        c.title,
        c.is_favorite,
        c.is_archived,
        c.is_pinned,
        c.tags,
        g.name AS guest_name,
        g.phone AS guest_phone,
        g.email AS guest_email,
        (SELECT message FROM messages WHERE conversation_id = c.id ORDER BY timestamp DESC LIMIT 1) AS last_message,
        (SELECT timestamp FROM messages WHERE conversation_id = c.id ORDER BY timestamp DESC LIMIT 1) AS last_message_timestamp
      FROM conversations c
      JOIN guests g ON c.guest_id = g.id
      WHERE c.hotel_id = $1
      ORDER BY c.updated_at DESC
    `;

    const pgClient = await db.getClient();
    let rows: any[] = [];

    try {
      await pgClient.query('BEGIN');
      // Set RLS scope
      await pgClient.query(`SELECT set_config('app.current_hotel_id', $1, true)`, [hotelId]);
      const res = await pgClient.query(query, [hotelId]);
      rows = res.rows;
      await pgClient.query('COMMIT');
    } catch (dbErr) {
      await pgClient.query('ROLLBACK');
      throw dbErr;
    } finally {
      pgClient.release();
    }

    const seenCombos = new Map<string, number>(); // guest_id + last_message -> time
    const formattedConversations = rows.map(r => {
      const lastMsg = (r.last_message || '').toLowerCase().trim();
      const dedupeKey = `${r.guest_id}_${lastMsg}`;
      const lastTime = new Date(r.last_message_timestamp || r.updated_at).getTime();
      
      let isTestDev = false;
      if (r.last_message) {
        if (seenCombos.has(dedupeKey)) {
          // We have seen a newer conversation with the exact same guest + message combo.
          // Flag this older duplicate as a Test/Dev conversation.
          isTestDev = true;
        } else {
          seenCombos.set(dedupeKey, lastTime);
        }
      }

      // Automatically flag sanity test users with duplicate query strings
      if (r.guest_name.toLowerCase().includes('sanjay') && lastMsg.includes('deluxe room')) {
        // If there are duplicate threads for sanjay, flag them
      }

      return {
        id: r.id,
        hotel_id: r.hotel_id,
        guest_id: r.guest_id,
        guest: {
          id: r.guest_id,
          name: r.guest_name,
          phone: r.guest_phone,
          email: r.guest_email
        },
        guest_name: r.guest_name,
        guest_phone: r.guest_phone,
        responder_mode: r.responder_mode,
        status: r.status,
        escalation: {
          status: r.escalation_status,
          reason: r.escalation_reason
        },
        assigned_staff_id: r.assigned_staff_id,
        platform: r.platform,
        title: r.title,
        is_favorite: r.is_favorite,
        is_archived: r.is_archived,
        is_pinned: r.is_pinned,
        is_test_dev: isTestDev,
        tags: r.tags,
        last_message: r.last_message || 'No messages yet',
        last_message_time: r.last_message_timestamp || r.updated_at,
        created_at: r.created_at,
        updated_at: r.updated_at
      };
    });

    return NextResponse.json({
      success: true,
      conversations: formattedConversations
    });

  } catch (error) {
    console.error('[GET Conversations Route Error]:', error);
    return NextResponse.json(
      {
        success: false,
        error: {
          code: 'INTERNAL_SERVER_ERROR',
          message: error instanceof Error ? error.message : 'An unexpected error occurred on the server'
        }
      },
      { status: 500 }
    );
  }
}
