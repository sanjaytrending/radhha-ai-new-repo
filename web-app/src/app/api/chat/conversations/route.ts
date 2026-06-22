import { NextResponse } from 'next/server';
import { db } from '@/lib/db/client';

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const hotelId = searchParams.get('hotel_id');

    if (!hotelId) {
      return NextResponse.json({ error: 'Bad Request: hotel_id is required' }, { status: 400 });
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

    return NextResponse.json({
      success: true,
      conversations: rows.map(r => ({
        id: r.id,
        hotel_id: r.hotel_id,
        guest: {
          id: r.guest_id,
          name: r.guest_name,
          phone: r.guest_phone,
          email: r.guest_email
        },
        responder_mode: r.responder_mode,
        status: r.status,
        escalation: {
          status: r.escalation_status,
          reason: r.escalation_reason
        },
        assigned_staff_id: r.assigned_staff_id,
        platform: r.platform,
        last_message: r.last_message || 'No messages yet',
        last_message_time: r.last_message_timestamp || r.updated_at,
        created_at: r.created_at,
        updated_at: r.updated_at
      }))
    });

  } catch (error) {
    console.error('[GET Conversations Route Error]:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Internal Server Error' },
      { status: 500 }
    );
  }
}
