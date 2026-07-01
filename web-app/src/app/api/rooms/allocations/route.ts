import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { db } from '@/lib/db/client';

const MANAGER_ROLES = ['Manager', 'Hotel Admin', 'Super Admin'];

// GET: Fetch all room allocations for the hotel
export async function GET(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !session.user) {
      return NextResponse.json({ success: false, error: { code: 'UNAUTHORIZED', message: 'Authentication required' } }, { status: 401 });
    }

    const { hotel_id: sessionHotelId, role: userRole } = session.user as any;
    const { searchParams } = new URL(req.url);
    const hotelId = userRole === 'Super Admin'
      ? (searchParams.get('hotel_id') || sessionHotelId)
      : sessionHotelId;

    const room_type_id = searchParams.get('room_type_id');

    let query = `
      SELECT ra.*, rt.name as room_type_name, rt.base_price as rt_base_price
      FROM room_allocations ra
      JOIN room_types rt ON ra.room_type_id = rt.id
      WHERE ra.hotel_id = $1 AND ra.is_deleted = FALSE
    `;
    const params: any[] = [hotelId];

    if (room_type_id) {
      query += ` AND ra.room_type_id = $2`;
      params.push(room_type_id);
    }

    query += ` ORDER BY ra.display_order ASC, ra.room_number ASC`;

    const result = await db.tenantQuery(hotelId, query, params);

    return NextResponse.json({ success: true, allocations: result.rows });
  } catch (error: any) {
    console.error('[GET Room Allocations Error]:', error);
    return NextResponse.json({ success: false, error: { code: 'INTERNAL_ERROR', message: error.message || 'Failed to fetch room allocations' } }, { status: 500 });
  }
}

// POST: Create a new room allocation
export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !session.user) {
      return NextResponse.json({ success: false, error: { code: 'UNAUTHORIZED', message: 'Authentication required' } }, { status: 401 });
    }

    const { hotel_id: sessionHotelId, role: userRole } = session.user as any;
    if (!MANAGER_ROLES.includes(userRole)) {
      return NextResponse.json({ success: false, error: { code: 'FORBIDDEN', message: 'Manager access required' } }, { status: 403 });
    }

    const body = await req.json();
    const {
      room_type_id,
      room_number,
      floor = 1,
      wing = null,
      bed_type = 'King Bed',
      capacity = 2,
      base_price,
      price_override = null,
      status = 'available',
      notes = null,
      staff_notes = null,
      amenities_override = null,
      display_order = 0,
    } = body;

    if (!room_type_id || !room_number) {
      return NextResponse.json({ success: false, error: { code: 'BAD_REQUEST', message: 'room_type_id and room_number are required' } }, { status: 400 });
    }

    const hotelId = sessionHotelId;

    // Verify room type exists
    const rtCheck = await db.tenantQuery(hotelId, 'SELECT id, base_price FROM room_types WHERE id = $1 AND hotel_id = $2', [room_type_id, hotelId]);
    if (rtCheck.rowCount === 0) {
      return NextResponse.json({ success: false, error: { code: 'NOT_FOUND', message: 'Room type not found' } }, { status: 404 });
    }

    const rtBasePrice = base_price !== undefined ? base_price : parseFloat(rtCheck.rows[0].base_price);

    // Check for duplicate room number
    const dupCheck = await db.tenantQuery(hotelId, 'SELECT id FROM room_allocations WHERE hotel_id = $1 AND room_number = $2 AND is_deleted = FALSE', [hotelId, room_number]);
    if (dupCheck.rowCount && dupCheck.rowCount > 0) {
      return NextResponse.json({ success: false, error: { code: 'DUPLICATE', message: `Room number ${room_number} already exists` } }, { status: 409 });
    }

    const insertQuery = `
      INSERT INTO room_allocations (
        hotel_id, room_type_id, room_number, floor, wing, bed_type, capacity,
        base_price, price_override, status, notes, staff_notes, amenities_override, display_order
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
      RETURNING *
    `;
    const result = await db.tenantQuery(hotelId, insertQuery, [
      hotelId, room_type_id, room_number, floor, wing, bed_type, capacity,
      rtBasePrice, price_override, status, notes, staff_notes,
      amenities_override ? JSON.stringify(amenities_override) : null, display_order
    ]);

    return NextResponse.json({ success: true, allocation: result.rows[0] });
  } catch (error: any) {
    console.error('[POST Room Allocation Error]:', error);
    return NextResponse.json({ success: false, error: { code: 'INTERNAL_ERROR', message: error.message || 'Failed to create room allocation' } }, { status: 500 });
  }
}

// PUT: Update a room allocation
export async function PUT(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !session.user) {
      return NextResponse.json({ success: false, error: { code: 'UNAUTHORIZED', message: 'Authentication required' } }, { status: 401 });
    }

    const { hotel_id: sessionHotelId, role: userRole } = session.user as any;
    if (!MANAGER_ROLES.includes(userRole)) {
      return NextResponse.json({ success: false, error: { code: 'FORBIDDEN', message: 'Manager access required' } }, { status: 403 });
    }

    const body = await req.json();
    const { action, allocations } = body;
    const hotelId = sessionHotelId;

    // Bulk reorder action
    if (action === 'reorder' && Array.isArray(allocations)) {
      const pgClient = await db.getClient();
      try {
        await pgClient.query('BEGIN');
        await pgClient.query(`SELECT set_config('app.current_hotel_id', $1, true)`, [hotelId]);
        for (const alloc of allocations) {
          await pgClient.query(
            'UPDATE room_allocations SET display_order = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2 AND hotel_id = $3',
            [alloc.display_order, alloc.id, hotelId]
          );
        }
        await pgClient.query('COMMIT');
        return NextResponse.json({ success: true, message: 'Display order updated successfully.' });
      } catch (err: any) {
        await pgClient.query('ROLLBACK');
        throw err;
      } finally {
        pgClient.release();
      }
    }

    // Single update
    const { id, ...fields } = body;
    if (!id) {
      return NextResponse.json({ success: false, error: { code: 'BAD_REQUEST', message: 'id is required for update' } }, { status: 400 });
    }

    // Check for duplicate room number if changing room_number
    if (fields.room_number) {
      const dupCheck = await db.tenantQuery(hotelId,
        'SELECT id FROM room_allocations WHERE hotel_id = $1 AND room_number = $2 AND is_deleted = FALSE AND id != $3',
        [hotelId, fields.room_number, id]
      );
      if (dupCheck.rowCount && dupCheck.rowCount > 0) {
        return NextResponse.json({ success: false, error: { code: 'DUPLICATE', message: `Room number ${fields.room_number} already exists` } }, { status: 409 });
      }
    }

    const setClauses: string[] = [];
    const updateParams: any[] = [];
    let paramIndex = 1;

    const allowedFields = ['room_number', 'floor', 'wing', 'bed_type', 'capacity', 'base_price', 'price_override', 'status', 'notes', 'staff_notes', 'amenities_override', 'display_order', 'room_type_id'];
    for (const field of allowedFields) {
      if (fields[field] !== undefined) {
        setClauses.push(`${field} = $${paramIndex}`);
        updateParams.push(fields[field]);
        paramIndex++;
      }
    }

    if (setClauses.length === 0) {
      return NextResponse.json({ success: false, error: { code: 'BAD_REQUEST', message: 'No fields to update' } }, { status: 400 });
    }

    setClauses.push(`updated_at = CURRENT_TIMESTAMP`);
    updateParams.push(id, hotelId);

    const updateQuery = `
      UPDATE room_allocations
      SET ${setClauses.join(', ')}
      WHERE id = $${paramIndex} AND hotel_id = $${paramIndex + 1}
      RETURNING *
    `;
    const result = await db.tenantQuery(hotelId, updateQuery, updateParams);

    if (result.rowCount === 0) {
      return NextResponse.json({ success: false, error: { code: 'NOT_FOUND', message: 'Room allocation not found' } }, { status: 404 });
    }

    return NextResponse.json({ success: true, allocation: result.rows[0] });
  } catch (error: any) {
    console.error('[PUT Room Allocation Error]:', error);
    return NextResponse.json({ success: false, error: { code: 'INTERNAL_ERROR', message: error.message || 'Failed to update room allocation' } }, { status: 500 });
  }
}

// DELETE: Soft delete a room allocation
export async function DELETE(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !session.user) {
      return NextResponse.json({ success: false, error: { code: 'UNAUTHORIZED', message: 'Authentication required' } }, { status: 401 });
    }

    const { hotel_id: sessionHotelId, role: userRole } = session.user as any;
    if (!MANAGER_ROLES.includes(userRole)) {
      return NextResponse.json({ success: false, error: { code: 'FORBIDDEN', message: 'Manager access required' } }, { status: 403 });
    }

    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id');
    if (!id) {
      return NextResponse.json({ success: false, error: { code: 'BAD_REQUEST', message: 'id parameter required' } }, { status: 400 });
    }

    const hotelId = sessionHotelId;

    // Soft delete
    const result = await db.tenantQuery(hotelId,
      `UPDATE room_allocations SET is_deleted = TRUE, deleted_at = CURRENT_TIMESTAMP, is_active = FALSE, updated_at = CURRENT_TIMESTAMP WHERE id = $1 AND hotel_id = $2 RETURNING *`,
      [id, hotelId]
    );

    if (result.rowCount === 0) {
      return NextResponse.json({ success: false, error: { code: 'NOT_FOUND', message: 'Room allocation not found' } }, { status: 404 });
    }

    // Also update the rooms table status to maintenance for backward compatibility
    await db.tenantQuery(hotelId,
      `UPDATE rooms SET status = 'maintenance' WHERE hotel_id = $1 AND room_number = $2`,
      [hotelId, result.rows[0].room_number]
    );

    return NextResponse.json({ success: true, message: 'Room allocation deleted successfully.' });
  } catch (error: any) {
    console.error('[DELETE Room Allocation Error]:', error);
    return NextResponse.json({ success: false, error: { code: 'INTERNAL_ERROR', message: error.message || 'Failed to delete room allocation' } }, { status: 500 });
  }
}
