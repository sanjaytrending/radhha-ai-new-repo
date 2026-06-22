import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '../../auth/[...nextauth]/route';
import { db } from '@/lib/db/client';
import { relaySocketEvent } from '@/lib/socket/relay';

const AUTHORIZED_ROLES = ['Manager', 'Hotel Admin', 'Super Admin'];

/**
 * GET: Lists all active and scheduled room blocks for a hotel.
 */
export async function GET(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !session.user) {
      return NextResponse.json({ error: 'Unauthorized: Session required.' }, { status: 401 });
    }

    const { hotel_id: sessionHotelId, role: userRole } = session.user as any;
    if (!AUTHORIZED_ROLES.includes(userRole)) {
      return NextResponse.json({ error: 'Forbidden: Insufficient privileges.' }, { status: 403 });
    }

    // Determine target hotel, enforcing session bounds unless Super Admin
    const { searchParams } = new URL(req.url);
    const targetHotelId = userRole === 'Super Admin'
      ? (searchParams.get('hotel_id') || sessionHotelId)
      : sessionHotelId;

    if (!targetHotelId) {
      return NextResponse.json({ error: 'hotel_id is required' }, { status: 400 });
    }

    const query = `
      SELECT rb.id, rb.hotel_id, rb.room_id, rb.block_type, rb.start_time::text, rb.end_time::text, rb.reason, rb.created_at, r.room_number
      FROM room_blocks rb
      JOIN rooms r ON rb.room_id = r.id
      WHERE rb.hotel_id = $1
      ORDER BY rb.start_time DESC
    `;
    
    // Query isolated by RLS context inside tenant transaction wrapper
    const result = await db.tenantQuery(targetHotelId, query, [targetHotelId]);

    return NextResponse.json({
      success: true,
      room_blocks: result.rows,
    });

  } catch (error: any) {
    console.error('[GET Room Blocks Error]:', error);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}

/**
 * POST: Creates a new room block (maintenance, cleaning, vip_hold, internal_use).
 * Validates that there are no overlapping active bookings for the room during the block period.
 */
export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !session.user) {
      return NextResponse.json({ error: 'Unauthorized: Session required.' }, { status: 401 });
    }

    const { hotel_id: sessionHotelId, role: userRole } = session.user as any;
    if (!AUTHORIZED_ROLES.includes(userRole)) {
      return NextResponse.json({ error: 'Forbidden: Insufficient privileges.' }, { status: 403 });
    }

    const body = await req.json();
    const {
      room_id,
      block_type, // 'maintenance', 'cleaning', 'vip_hold', 'internal_use'
      start_time,
      end_time,
      reason,
    } = body;

    if (!room_id || !block_type || !start_time || !end_time) {
      return NextResponse.json(
        { error: 'Bad Request: Missing room_id, block_type, start_time, or end_time' },
        { status: 400 }
      );
    }

    const start = new Date(start_time);
    const end = new Date(end_time);
    if (isNaN(start.getTime()) || isNaN(end.getTime()) || end <= start) {
      return NextResponse.json({ error: 'Bad Request: Invalid date range.' }, { status: 400 });
    }

    // hotel_id sourced strictly from authenticated session
    const hotel_id = sessionHotelId;

    const pgClient = await db.getClient();
    try {
      await pgClient.query('BEGIN');
      await pgClient.query("SELECT set_config('app.current_hotel_id', $1, true)", [hotel_id]);

      // 1. Fetch room details (ensures room belongs to hotel)
      const roomQuery = `SELECT room_number FROM rooms WHERE id = $1 AND hotel_id = $2 FOR UPDATE`;
      const roomRes = await pgClient.query(roomQuery, [room_id, hotel_id]);
      if (roomRes.rowCount === 0) {
        await pgClient.query('ROLLBACK');
        return NextResponse.json({ error: 'Room not found.' }, { status: 404 });
      }
      const { room_number } = roomRes.rows[0];

      // 2. Validate conflicts: check if room has active bookings during the block period
      const conflictQuery = `
        SELECT id, booking_reference 
        FROM bookings
        WHERE hotel_id = $1
          AND room_id = $2
          AND status != 'cancelled'
          AND (check_in < $3 AND check_out > $4)
        FOR UPDATE
      `;
      const conflictRes = await pgClient.query(conflictQuery, [
        hotel_id,
        room_id,
        end.toISOString().slice(0, 10),
        start.toISOString().slice(0, 10)
      ]);

      if (conflictRes.rowCount && conflictRes.rowCount > 0) {
        await pgClient.query('ROLLBACK');
        return NextResponse.json(
          { 
            error: `Room conflict: Room is already booked under reference ${conflictRes.rows[0].booking_reference} during the requested block window.` 
          },
          { status: 409 }
        );
      }

      // 3. Insert the room block record
      const insertQuery = `
        INSERT INTO room_blocks (hotel_id, room_id, block_type, start_time, end_time, reason)
        VALUES ($1, $2, $3, $4, $5, $6)
        RETURNING *
      `;
      const result = await pgClient.query(insertQuery, [
        hotel_id,
        room_id,
        block_type,
        start,
        end,
        reason || null
      ]);
      const block = result.rows[0];

      // 4. Update the room table status if block is currently active
      const now = new Date();
      if (now >= start && now <= end) {
        const roomStatus = block_type === 'cleaning' ? 'maintenance' : (block_type === 'maintenance' ? 'maintenance' : 'available');
        await pgClient.query('UPDATE rooms SET status = $1 WHERE id = $2', [roomStatus, room_id]);
      }

      // Commit transaction
      await pgClient.query('COMMIT');

      // 5. Emit real-time Socket.IO notification to staff
      await relaySocketEvent(hotel_id, 'room_blocked', {
        room_id,
        room_number,
        block_type,
        reason,
        start_time,
        end_time,
      });

      return NextResponse.json({
        success: true,
        room_block: block,
      });
    } catch (txErr) {
      await pgClient.query('ROLLBACK');
      throw txErr;
    } finally {
      pgClient.release();
    }

  } catch (error: any) {
    console.error('[POST Room Block Error]:', error);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}

/**
 * DELETE: Deletes/cancels a room block hold.
 */
export async function DELETE(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !session.user) {
      return NextResponse.json({ error: 'Unauthorized: Session required.' }, { status: 401 });
    }

    const { hotel_id: sessionHotelId, role: userRole } = session.user as any;
    if (!AUTHORIZED_ROLES.includes(userRole)) {
      return NextResponse.json({ error: 'Forbidden: Insufficient privileges.' }, { status: 403 });
    }

    const { block_id } = await req.json();

    if (!block_id) {
      return NextResponse.json({ error: 'Missing block_id parameter.' }, { status: 400 });
    }

    const hotel_id = sessionHotelId;
    const pgClient = await db.getClient();
    try {
      await pgClient.query('BEGIN');
      await pgClient.query("SELECT set_config('app.current_hotel_id', $1, true)", [hotel_id]);

      // Retrieve block info before deletion to check if we need to restore room status
      const blockQuery = `SELECT room_id, start_time, end_time, block_type FROM room_blocks WHERE id = $1 AND hotel_id = $2 FOR UPDATE`;
      const blockRes = await pgClient.query(blockQuery, [block_id, hotel_id]);

      if (blockRes.rowCount === 0) {
        await pgClient.query('ROLLBACK');
        return NextResponse.json({ error: 'Room block not found.' }, { status: 404 });
      }

      const block = blockRes.rows[0];

      // Delete the block
      await pgClient.query(`DELETE FROM room_blocks WHERE id = $1 AND hotel_id = $2`, [block_id, hotel_id]);

      // Restore room status if currently active
      const now = new Date();
      const start = new Date(block.start_time);
      const end = new Date(block.end_time);
      if (now >= start && now <= end) {
        await pgClient.query(`UPDATE rooms SET status = 'available' WHERE id = $1`, [block.room_id]);
      }

      await pgClient.query('COMMIT');

      // Emit socket update
      await relaySocketEvent(hotel_id, 'room_blocked_removed', {
        block_id,
        room_id: block.room_id,
      });

      return NextResponse.json({
        success: true,
        message: 'Room block removed successfully.',
      });
    } catch (txErr) {
      await pgClient.query('ROLLBACK');
      throw txErr;
    } finally {
      pgClient.release();
    }

  } catch (error: any) {
    console.error('[DELETE Room Block Error]:', error);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}
