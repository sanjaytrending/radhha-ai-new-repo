import { db } from '../db/client';
import { writeAuditLog } from '../security/audit';
import { calculateBookingPrice, generateBookingReference, logBookingHistory, logAnalyticsEvent } from '../bookings';
import { relaySocketEvent } from '../socket/relay';
import { notifyBookingCreated, notifyBookingCancelled, notifyEscalation } from '../notifications';
import { updateConversationMode } from '../db';

interface ToolResponse {
  success: boolean;
  result?: any;
  error?: string;
}

/**
 * Validates check-in/check-out dates.
 */
function isValidDateRange(checkIn: string, checkOut: string): boolean {
  const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
  if (!dateRegex.test(checkIn) || !dateRegex.test(checkOut)) {
    return false;
  }
  const inDate = new Date(checkIn);
  const outDate = new Date(checkOut);
  return !isNaN(inDate.getTime()) && !isNaN(outDate.getTime()) && outDate > inDate;
}

/**
 * Secures and executes AI tool calls with strict validation, scoping, audit trails, and concurrency control.
 */
export async function executeAITool(
  hotelId: string,
  conversationId: string,
  toolName: string,
  args: any
): Promise<ToolResponse> {
  const clientIp = '127.0.0.1'; // Internal AI gateway loopback
  
  // 1. Verify Authentication & Hotel Ownership of Conversation
  const convRes = await db.query(
    'SELECT id, guest_id, responder_mode FROM conversations WHERE id = $1 AND hotel_id = $2',
    [conversationId, hotelId]
  );
  if (convRes.rowCount === 0) {
    writeAuditLog(null, hotelId, 'UNAUTHORIZED_AI_TOOL_EXECUTION', 'conversations', conversationId, null, clientIp, null, {
      tool: toolName,
      reason: 'Conversation does not belong to hotel or does not exist.'
    });
    return { success: false, error: 'Unauthorized: Conversation scope mismatch.' };
  }

  const conversation = convRes.rows[0];

  // 2. Route to appropriate tool handler
  try {
    switch (toolName) {
      case 'check_room_availability': {
        const { room_type_id, check_in, check_out } = args;
        
        // Input Validation
        if (!check_in || !check_out) {
          return { success: false, error: 'Missing required dates check_in or check_out.' };
        }
        if (!isValidDateRange(check_in, check_out)) {
          return { success: false, error: 'Invalid date range. Check-out must be after check-in and in YYYY-MM-DD format.' };
        }
        if (room_type_id && !/^[0-9a-fA-F-]{36}$/.test(room_type_id)) {
          return { success: false, error: 'Invalid room_type_id UUID format.' };
        }

        // Fetch unbooked rooms matching criteria
        const query = `
          SELECT r.id, r.room_number, rt.name as room_type_name, rt.base_price
          FROM rooms r
          JOIN room_types rt ON r.room_type_id = rt.id
          WHERE r.hotel_id = $1
            AND ($2::UUID IS NULL OR r.room_type_id = $2)
            AND r.status = 'available'
            AND NOT EXISTS (
              SELECT 1 FROM bookings b
              WHERE b.room_id = r.id
                AND b.status != 'cancelled'
                AND (b.check_in < $3 AND b.check_out > $4)
            )
            AND NOT EXISTS (
              SELECT 1 FROM room_blocks rb
              WHERE rb.room_id = r.id
                AND (rb.start_time < CAST($3 || ' 23:59:59' AS TIMESTAMP) AND rb.end_time > CAST($4 || ' 00:00:00' AS TIMESTAMP))
            )
          ORDER BY r.room_number ASC
        `;
        const res = await db.query(query, [hotelId, room_type_id || null, check_out, check_in]);
        const rowCount = res.rowCount ?? 0;
        
        // Write operational audit log
        writeAuditLog(null, hotelId, 'AI_TOOL_CHECK_AVAILABILITY', 'conversations', conversationId, null, clientIp, null, {
          room_type_id,
          check_in,
          check_out,
          rooms_found: rowCount
        });

        return {
          success: true,
          result: {
            available: rowCount > 0,
            room_count: rowCount,
            rooms: res.rows.slice(0, 5).map(r => ({
              room_number: r.room_number,
              room_type: r.room_type_name,
              price: r.base_price
            }))
          }
        };
      }

      case 'create_reservation': {
        const { room_type_id, check_in, check_out, guest_name, guest_phone } = args;

        // Input Validation
        if (!room_type_id || !check_in || !check_out || !guest_name || !guest_phone) {
          return { success: false, error: 'Missing required parameters for booking creation.' };
        }
        if (!/^[0-9a-fA-F-]{36}$/.test(room_type_id)) {
          return { success: false, error: 'Invalid room_type_id UUID format.' };
        }
        if (!isValidDateRange(check_in, check_out)) {
          return { success: false, error: 'Invalid date range.' };
        }

        // Establish database client for Pessimistic Locked transaction execution
        const pgClient = await db.getClient();
        try {
          await pgClient.query('BEGIN');
          await pgClient.query("SELECT set_config('app.current_hotel_id', $1, true)", [hotelId]);

          // Pessimistically allocate an available room using SKIP LOCKED to avoid double-bookings and deadlocks
          const selectRoomQuery = `
            SELECT r.id, r.room_number
            FROM rooms r
            WHERE r.hotel_id = $1
              AND r.room_type_id = $2
              AND r.status = 'available'
              AND NOT EXISTS (
                SELECT 1 FROM bookings b
                WHERE b.room_id = r.id
                  AND b.status != 'cancelled'
                  AND (b.check_in < $3 AND b.check_out > $4)
              )
              AND NOT EXISTS (
                SELECT 1 FROM room_blocks rb
                WHERE rb.room_id = r.id
                  AND (rb.start_time < CAST($3 || ' 23:59:59' AS TIMESTAMP) AND rb.end_time > CAST($4 || ' 00:00:00' AS TIMESTAMP))
              )
            ORDER BY r.room_number ASC
            LIMIT 1
            FOR UPDATE SKIP LOCKED
          `;
          const roomRes = await pgClient.query(selectRoomQuery, [hotelId, room_type_id, check_out, check_in]);
          
          if (roomRes.rowCount === 0) {
            await pgClient.query('ROLLBACK');
            return { success: false, error: 'No rooms of this type are available for the selected dates.' };
          }

          const allocatedRoom = roomRes.rows[0];

          // Calculate price details
          const pricing = await calculateBookingPrice(hotelId, room_type_id, check_in, check_out, 0);

          // Resolve or create guest
          let guestId = conversation.guest_id;
          if (!guestId) {
            const guestLookup = await pgClient.query(
              'SELECT id FROM guests WHERE hotel_id = $1 AND phone = $2',
              [hotelId, guest_phone]
            );
            if (guestLookup.rowCount && guestLookup.rowCount > 0) {
              guestId = guestLookup.rows[0].id;
            } else {
              const createGuest = await pgClient.query(
                'INSERT INTO guests (hotel_id, name, phone) VALUES ($1, $2, $3) RETURNING id',
                [hotelId, guest_name, guest_phone]
              );
              guestId = createGuest.rows[0].id;
            }
          }

          // Insert the Booking
          const bookingRef = generateBookingReference();
          const insertBookingQuery = `
            INSERT INTO bookings (
              hotel_id, guest_id, room_id, booking_reference, check_in, check_out,
              status, subtotal, tax_amount, discount_amount, total_amount, payment_status, source
            )
            VALUES ($1, $2, $3, $4, $5, $6, 'pending', $7, $8, 0, $9, 'pending', 'whatsapp')
            RETURNING *
          `;
          const bookingRes = await pgClient.query(insertBookingQuery, [
            hotelId,
            guestId,
            allocatedRoom.id,
            bookingRef,
            check_in,
            check_out,
            pricing.subtotal,
            pricing.taxAmount,
            pricing.totalAmount
          ]);
          const booking = bookingRes.rows[0];

          // Audit trail & Analytics
          await logBookingHistory(pgClient, hotelId, booking.id, null, null, 'pending', {
            action: 'ai_creation',
            room_number: allocatedRoom.room_number,
            pricing
          });
          await logAnalyticsEvent(pgClient, hotelId, 'booking_created', 'bookings', booking.id, {
            total_amount: pricing.totalAmount,
            source: 'ai_agent'
          });

          await pgClient.query('COMMIT');

          // Broadcast Socket events and alerts
          await relaySocketEvent(hotelId, 'booking_created', {
            booking_id: booking.id,
            booking_reference: bookingRef,
            guest_name,
            room_number: allocatedRoom.room_number,
            total_amount: pricing.totalAmount
          });
          await notifyBookingCreated(hotelId, guest_name, booking.id, allocatedRoom.room_number, check_in);

          // Log operational audit
          writeAuditLog(null, hotelId, 'AI_TOOL_CREATE_RESERVATION', 'bookings', booking.id, null, clientIp, null, {
            room_type_id,
            room_number: allocatedRoom.room_number,
            booking_reference: bookingRef,
            total_amount: pricing.totalAmount
          });

          return {
            success: true,
            result: {
              booking_reference: bookingRef,
              room_number: allocatedRoom.room_number,
              total_amount: pricing.totalAmount,
              status: 'pending'
            }
          };
        } catch (err: any) {
          await pgClient.query('ROLLBACK');
          throw err;
        } finally {
          pgClient.release();
        }
      }

      case 'cancel_booking': {
        const { booking_reference, reason } = args;

        if (!booking_reference) {
          return { success: false, error: 'Missing booking_reference for cancellation.' };
        }

        const pgClient = await db.getClient();
        try {
          await pgClient.query('BEGIN');
          await pgClient.query("SELECT set_config('app.current_hotel_id', $1, true)", [hotelId]);

          // Fetch booking and lock row
          const bookingRes = await pgClient.query(
            'SELECT b.id, b.status, r.room_number, g.name as guest_name FROM bookings b JOIN rooms r ON b.room_id = r.id JOIN guests g ON b.guest_id = g.id WHERE b.booking_reference = $1 AND b.hotel_id = $2 FOR UPDATE',
            [booking_reference, hotelId]
          );

          if (bookingRes.rowCount === 0) {
            await pgClient.query('ROLLBACK');
            return { success: false, error: 'Booking reference not found.' };
          }

          const booking = bookingRes.rows[0];
          if (booking.status === 'cancelled') {
            await pgClient.query('ROLLBACK');
            return { success: true, result: { message: 'Booking is already cancelled.' } };
          }

          // Update status
          await pgClient.query(
            "UPDATE bookings SET status = 'cancelled' WHERE id = $1",
            [booking.id]
          );

          await logBookingHistory(pgClient, hotelId, booking.id, null, booking.status, 'cancelled', {
            action: 'ai_cancellation',
            reason: reason || 'Requested by guest via AI'
          });

          await pgClient.query('COMMIT');

          // Notify dashboard & staff
          await relaySocketEvent(hotelId, 'booking_updated', {
            booking_id: booking.id,
            booking_reference,
            status: 'cancelled',
            payment_status: 'pending',
            changes: { status: { old: booking.status, new: 'cancelled' } }
          });
          await notifyBookingCancelled(hotelId, booking.guest_name, booking.id);

          // Log operational audit
          writeAuditLog(null, hotelId, 'AI_TOOL_CANCEL_BOOKING', 'bookings', booking.id, null, clientIp, null, {
            booking_reference,
            reason
          });

          return {
            success: true,
            result: {
              booking_reference,
              status: 'cancelled',
              message: 'Successfully cancelled reservation.'
            }
          };
        } catch (err: any) {
          await pgClient.query('ROLLBACK');
          throw err;
        } finally {
          pgClient.release();
        }
      }

      case 'escalate_to_human': {
        const { reason } = args;
        if (!reason) {
          return { success: false, error: 'Escalation reason is required.' };
        }

        await updateConversationMode(conversationId, 'human');
        await db.query(
          `UPDATE conversations 
           SET escalation_status = 'pending', escalation_reason = $1, status = 'waiting_for_staff' 
           WHERE id = $2`,
          [reason, conversationId]
        );
        
        // Broadcast takeover and escalation events
        await notifyEscalation(hotelId, conversationId, 'Guest', reason);
        await relaySocketEvent(hotelId, 'takeover', {
          conversation_id: conversationId,
          responder_mode: 'human',
          assigned_staff_id: null
        });
        await relaySocketEvent(hotelId, 'escalation', {
          conversation_id: conversationId,
          reason,
          guest_name: 'Guest'
        });

        // Log operational audit
        writeAuditLog(null, hotelId, 'AI_TOOL_ESCALATE_TO_HUMAN', 'conversations', conversationId, null, clientIp, null, {
          reason
        });

        return {
          success: true,
          result: {
            message: 'Successfully escalated to human staff.',
            status: 'human'
          }
        };
      }

      default: {
        return { success: false, error: `Unsupported tool: ${toolName}` };
      }
    }
  } catch (err: any) {
    console.error(`[AI Tool Execution Exception] Tool: ${toolName}:`, err);
    return { success: false, error: err.message || 'Internal execution failure.' };
  }
}
