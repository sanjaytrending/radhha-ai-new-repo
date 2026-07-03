import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { db } from '@/lib/db/client';
import { logBookingHistory, logAnalyticsEvent, calculatePricingDetails } from '@/lib/bookings';
import { relaySocketEvent } from '@/lib/socket/relay';
import { notifyBookingCancelled } from '@/lib/notifications';
import { writeAuditLog, logSecurityEvent } from '@/lib/security/audit';
import { enqueueBackgroundJob } from '@/lib/jobs/worker';
import { createEmailLogEntry } from '@/lib/email/email';

/**
 * GET: Retrieves booking details joined with guest and room info, plus its full modification history.
 */
export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    
    // Validate UUID format to prevent database query errors on malformed parameters (e.g. 'undefined')
    const uuidRegex = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;
    if (!id || !uuidRegex.test(id)) {
      return NextResponse.json({ error: 'Invalid booking ID format.' }, { status: 400 });
    }
    
    const { searchParams } = new URL(req.url);
    const ipAddress = req.headers.get('x-forwarded-for') || '0.0.0.0';

    // 1. Resolve Session Context
    const session = await getServerSession(authOptions);
    if (!session || !session.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { hotel_id: sessionHotelId, role: userRole, id: userId } = session.user as any;

    // Super Admin can optionally filter by hotel_id; others are bound to their session
    const hotelId = userRole === 'Super Admin'
      ? (searchParams.get('hotel_id') || sessionHotelId)
      : sessionHotelId;

    if (!hotelId) {
      return NextResponse.json({ error: 'hotel_id is required' }, { status: 400 });
    }

    // 2. Fetch booking details scoped by hotel_id
    const bookingQuery = `
      SELECT b.id, b.hotel_id, b.guest_id, b.room_id, b.booking_reference, b.check_in, b.check_out, 
             b.status, b.subtotal, b.tax_amount, b.discount_amount, b.total_amount, b.payment_status, 
             b.source, b.created_at, g.name as guest_name, g.phone as guest_phone, r.room_number, rt.name as room_type_name
      FROM bookings b
      JOIN guests g ON b.guest_id = g.id
      JOIN rooms r ON b.room_id = r.id
      JOIN room_types rt ON r.room_type_id = rt.id
      WHERE b.id = $1 AND b.hotel_id = $2
    `;
    const bookingRes = await db.tenantQuery(hotelId, bookingQuery, [id, hotelId]);

    if (bookingRes.rowCount === 0) {
      // Check if booking exists under a different hotel (BOLA detection)
      const checkBolaQuery = `SELECT hotel_id FROM bookings WHERE id = $1`;
      const checkBolaRes = await db.query(checkBolaQuery, [id]);

      if (checkBolaRes.rowCount && checkBolaRes.rowCount > 0) {
        const actualHotelId = checkBolaRes.rows[0].hotel_id;
        
        logSecurityEvent(
          sessionHotelId,
          userId,
          'permission_denial',
          'critical',
          ipAddress,
          {
            reason: 'BOLA booking access violation attempt',
            attempted_booking_id: id,
            attempted_hotel_id: hotelId,
            actual_hotel_id: actualHotelId
          }
        );
      }

      return NextResponse.json({ error: 'Booking not found.' }, { status: 404 });
    }

    const booking = bookingRes.rows[0];

    // Log successful data retrieval audit trail
    writeAuditLog(
      userId,
      hotelId,
      'VIEW_BOOKING',
      'bookings',
      id,
      null,
      ipAddress,
      req.headers.get('user-agent'),
      { booking_reference: booking.booking_reference }
    );

    // 3. Fetch booking history
    const historyQuery = `
      SELECT bh.id, bh.user_id, bh.previous_status, bh.new_status, bh.changes, bh.timestamp, u.email as staff_email
      FROM booking_history bh
      LEFT JOIN users u ON bh.user_id = u.id
      WHERE bh.booking_id = $1 AND bh.hotel_id = $2
      ORDER BY bh.timestamp DESC
    `;
    const historyRes = await db.tenantQuery(hotelId, historyQuery, [id, hotelId]);

    return NextResponse.json({
      success: true,
      booking,
      history: historyRes.rows,
    });

  } catch (error: any) {
    console.error('[GET Single Booking Error]:', error);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}

/**
 * PATCH: Transactional booking update / status modification with diff loggers.
 */
export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getServerSession(authOptions);
  if (!session || !session.user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { id } = await params;
  
  // Validate UUID format to prevent database query errors on malformed parameters (e.g. 'undefined')
  const uuidRegex = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;
  if (!id || !uuidRegex.test(id)) {
    return NextResponse.json({ error: 'Invalid booking ID format.' }, { status: 400 });
  }
  
  const pgClient = await db.getClient();
  try {
    const body = await req.json();
    const {
      status, // 'pending' | 'confirmed' | 'checked_in' | 'checked_out' | 'cancelled' | 'no_show'
      payment_status, // 'pending' | 'paid' | 'partially_refunded' | 'refunded' | 'failed'
      room_id,
      check_in,
      check_out,
      guest_name,
      guest_phone,
      guest_email,
    } = body;

    // hotel_id sourced strictly from authenticated session
    const hotel_id = (session.user as any).hotel_id;
    const staff_user_id = (session.user as any).id;

    // Start transaction
    await pgClient.query('BEGIN');
    await pgClient.query("SELECT set_config('app.current_hotel_id', $1, true)", [hotel_id]);


    // 1. Fetch original booking row with lock
    const originalQuery = `
      SELECT b.id, b.status, b.payment_status, b.room_id, b.check_in, b.check_out,
             b.subtotal, b.tax_amount, b.discount_amount, b.total_amount, b.booking_reference,
             b.guest_id, g.name as guest_name, g.phone as guest_phone, g.email as guest_email
      FROM bookings b
      JOIN guests g ON b.guest_id = g.id
      WHERE b.id = $1 AND b.hotel_id = $2
      FOR UPDATE
    `;
    const originalRes = await pgClient.query(originalQuery, [id, hotel_id]);
    if (originalRes.rowCount === 0) {
      await pgClient.query('ROLLBACK');
      return NextResponse.json({ error: 'Booking not found.' }, { status: 404 });
    }
    const original = originalRes.rows[0];

    // Past-date prevention (cannot move booking start date to the past)
    if (check_in) {
      const todayStr = new Date().toISOString().split('T')[0];
      if (check_in < todayStr && check_in !== original.check_in) {
        await pgClient.query('ROLLBACK');
        return NextResponse.json({ error: 'Cannot move booking check-in date to a past date.' }, { status: 400 });
      }
    }

    // 2. Conflict Checks if shifting room/dates
    const newRoomId = room_id || original.room_id;
    const newCheckIn = check_in || original.check_in;
    const newCheckOut = check_out || original.check_out;

    if (room_id || check_in || check_out) {
      const conflictQuery = `
        SELECT id, booking_reference 
        FROM bookings
        WHERE hotel_id = $1
          AND room_id = $2
          AND id != $3
          AND status != 'cancelled'
          AND (check_in < $4 AND check_out > $5)
        LIMIT 1
      `;
      const conflictRes = await pgClient.query(conflictQuery, [
        hotel_id,
        newRoomId,
        id,
        newCheckOut,
        newCheckIn,
      ]);

      if (conflictRes.rowCount && conflictRes.rowCount > 0) {
        await pgClient.query('ROLLBACK');
        return NextResponse.json(
          { error: `Room conflict: Room is already booked under ref ${conflictRes.rows[0].booking_reference} for these dates.` },
          { status: 409 }
        );
      }
    }

    // 3. Compute Diffs and Updates
    const changes: Record<string, { old: any; new: any }> = {};
    
    // Update guest record if details provided
    if (guest_name !== undefined || guest_phone !== undefined || guest_email !== undefined) {
      const guestUpdates: string[] = [];
      const guestParams: any[] = [];
      let gIndex = 1;

      if (guest_name !== undefined && guest_name !== original.guest_name) {
        guestUpdates.push(`name = $${gIndex}`);
        guestParams.push(guest_name);
        gIndex++;
        changes['guest_name'] = { old: original.guest_name, new: guest_name };
      }
      if (guest_phone !== undefined && guest_phone !== original.guest_phone) {
        guestUpdates.push(`phone = $${gIndex}`);
        guestParams.push(guest_phone);
        gIndex++;
        changes['guest_phone'] = { old: original.guest_phone, new: guest_phone };
      }
      if (guest_email !== undefined && guest_email !== original.guest_email) {
        guestUpdates.push(`email = $${gIndex}`);
        guestParams.push(guest_email);
        gIndex++;
        changes['guest_email'] = { old: original.guest_email || null, new: guest_email };
      }

      if (guestUpdates.length > 0) {
        guestParams.push(original.guest_id, hotel_id);
        await pgClient.query(`
          UPDATE guests 
          SET ${guestUpdates.join(', ')} 
          WHERE id = $${gIndex} AND hotel_id = $${gIndex + 1}
        `, guestParams);
      }
    }

    const updates: string[] = [];
    const queryParams: any[] = [];
    let paramIndex = 1;

    const addUpdateField = (field: string, newValue: any, oldValue: any) => {
      if (newValue !== undefined && newValue !== oldValue) {
        changes[field] = { old: oldValue, new: newValue };
        updates.push(`${field} = $${paramIndex}`);
        queryParams.push(newValue);
        paramIndex++;
      }
    };

    addUpdateField('status', status, original.status);
    addUpdateField('payment_status', payment_status, original.payment_status);
    addUpdateField('room_id', room_id, original.room_id);
    addUpdateField('check_in', check_in, original.check_in);
    addUpdateField('check_out', check_out, original.check_out);

    if (updates.length === 0) {
      await pgClient.query('COMMIT');
      return NextResponse.json({ success: true, message: 'No updates requested.' });
    }

    // Execute dynamic update query
    queryParams.push(id, hotel_id);
    const updateQuery = `
      UPDATE bookings 
      SET ${updates.join(', ')}
      WHERE id = $${paramIndex} AND hotel_id = $${paramIndex + 1}
      RETURNING *
    `;
    const updateRes = await pgClient.query(updateQuery, queryParams);
    const updatedBooking = updateRes.rows[0];

    // 4. Update physical room status based on lifecycle transition
    if (status && status !== original.status) {
      let roomStatus = 'available';
      if (status === 'checked_in') {
        roomStatus = 'occupied';
      } else if (status === 'checked_out') {
        roomStatus = 'cleaning'; // Sets block state trigger
      } else if (status === 'maintenance') {
        roomStatus = 'maintenance';
      }

      await pgClient.query('UPDATE rooms SET status = $1 WHERE id = $2', [roomStatus, newRoomId]);
    }

    // 5. Log history log
    await logBookingHistory(
      pgClient,
      hotel_id,
      id,
      staff_user_id || null,
      original.status,
      status || original.status,
      {
        action: 'modify',
        fields_changed: changes,
      }
    );

    // 6. Log Analytics event if status changed
    if (status && status !== original.status) {
      await logAnalyticsEvent(
        pgClient,
        hotel_id,
        `booking_status_${status}`,
        'bookings',
        id,
        {
          reference: original.booking_reference,
          previous_status: original.status,
        }
      );
    }

    await pgClient.query('COMMIT');

    // If status transitioned to cancelled, notify
    if (status === 'cancelled') {
      await notifyBookingCancelled(hotel_id, original.guest_name, id);
    }

    // If status transitioned to confirmed, send confirmation email
    if (status === 'confirmed' && original.status !== 'confirmed') {
      (async () => {
        try {
          const detailsQuery = `
            SELECT b.booking_reference, b.check_in, b.check_out, b.total_amount,
                   g.name as guest_name, g.email as guest_email,
                   rt.name as room_type_name,
                   h.name as hotel_name
            FROM bookings b
            JOIN guests g ON b.guest_id = g.id
            JOIN rooms r ON b.room_id = r.id
            JOIN room_types rt ON r.room_type_id = rt.id
            JOIN hotels h ON b.hotel_id = h.id
            WHERE b.id = $1 AND b.hotel_id = $2
            LIMIT 1
          `;
          const detailsRes = await db.tenantQuery(hotel_id, detailsQuery, [id, hotel_id]);
          if (detailsRes.rowCount && detailsRes.rowCount > 0) {
            const details = detailsRes.rows[0];
            if (details.guest_email) {
              const bookingSubject = `Booking Confirmed — ${details.hotel_name}`;
              const bookingLogId = await createEmailLogEntry(hotel_id, details.guest_email, bookingSubject);

              await enqueueBackgroundJob(hotel_id, 'send_email', {
                emailType: 'booking_confirmation',
                recipient: details.guest_email,
                payload: {
                  guestName: details.guest_name || 'Guest',
                  hotelName: details.hotel_name,
                  roomType: details.room_type_name,
                  checkIn: details.check_in,
                  checkOut: details.check_out,
                  confirmationCode: details.booking_reference,
                  totalAmount: details.total_amount.toString(),
                  currency: 'INR',
                },
                logId: bookingLogId
              });
            }
          }
        } catch (emailErr) {
          console.error('[Queue Booking Confirmation Patch Error]:', emailErr);
        }
      })();
    }

    // 7. Relays realtime Socket.io notification
    await relaySocketEvent(hotel_id, 'booking_updated', {
      booking_id: id,
      booking_reference: original.booking_reference,
      status: updatedBooking.status,
      payment_status: updatedBooking.payment_status,
      changes,
    });

    return NextResponse.json({
      success: true,
      booking: updatedBooking,
    });

  } catch (error: any) {
    await pgClient.query('ROLLBACK');
    console.error('[PATCH Booking Modification Error]:', error);
    return NextResponse.json(
      { error: error.message || 'Internal Server Error' },
      { status: 500 }
    );
  } finally {
    pgClient.release();
  }
}
