import { db } from '../db/client';

export type IntentType = 'occupancy' | 'revenue' | 'rooms' | 'payments' | 'vip_guests' | 'booking_ref' | 'general';

// ── RAG / confidence thresholds (Item 5b — single configurable source) ──────
// RAG_RETRIEVAL_FLOOR: minimum cosine similarity for a chunk to be retrieved at all.
// RAG_CONFIDENCE_FLOOR: minimum best-match similarity below which we escalate to a human.
// Both are env-overridable so they can be tuned without code changes. Keep
// RETRIEVAL_FLOOR <= CONFIDENCE_FLOOR (a chunk can be retrieved but still be
// low-confidence enough to warrant human escalation).
export const RAG_RETRIEVAL_FLOOR = parseFloat(process.env.RAG_RETRIEVAL_FLOOR || '0.65');
export const RAG_CONFIDENCE_FLOOR = parseFloat(process.env.RAG_CONFIDENCE_FLOOR || '0.75');

/**
 * Classifies the guest message intent using regex-based pattern matching.
 */
export function classifyIntent(message: string): IntentType {
  const clean = message.toLowerCase().trim();

  // Booking Reference check
  if (/RDH-\d{8}-[A-Z0-9]{8}/i.test(clean) || (clean.includes('booking') && (clean.includes('ref') || clean.includes('id') || clean.includes('status') || clean.includes('find') || clean.includes('search')))) {
    return 'booking_ref';
  }

  // Occupancy checks
  if (clean.includes('occupancy') || clean.includes('occupied') || clean.includes('fill rate') || clean.includes('how many rooms are full')) {
    return 'occupancy';
  }

  // Revenue checks
  if (clean.includes('revenue') || clean.includes('earnings') || clean.includes('how much did we make') || clean.includes('income') || clean.includes('collected')) {
    return 'revenue';
  }

  // Rooms checks
  if ((clean.includes('rooms') && (clean.includes('list') || clean.includes('status') || clean.includes('show') || clean.includes('all'))) || clean.includes('room status') || clean.includes('room inventory')) {
    return 'rooms';
  }

  // Payments checks
  if (clean.includes('payments') || clean.includes('transactions') || clean.includes('paid amount') || clean.includes('ledger')) {
    return 'payments';
  }

  // VIP Guests checks
  if (clean.includes('vip') || clean.includes('high value guest') || clean.includes('premium guest')) {
    return 'vip_guests';
  }

  return 'general';
}

/**
 * Executes a direct structured Postgres query based on classified intent.
 * Bypasses LLM hallucinations by retrieving ground truth directly.
 */
export async function executeStructuredQuery(hotelId: string, intent: IntentType, message: string): Promise<string> {
  const pgClient = await db.getClient();
  try {
    await pgClient.query('BEGIN');
    await pgClient.query(`SELECT set_config('app.current_hotel_id', $1, true)`, [hotelId]);

    switch (intent) {
      case 'booking_ref': {
        const match = message.match(/RDH-\d{8}-[A-Z0-9]{8}/i);
        const ref = match ? match[0].toUpperCase() : '';
        if (!ref) {
          // Fallback to recent booking for this guest if no ref in text
          const recentRes = await pgClient.query(`
            SELECT b.booking_reference, b.check_in, b.check_out, b.status, b.total_amount, g.name as guest_name, r.room_number 
            FROM bookings b 
            JOIN guests g ON b.guest_id = g.id 
            JOIN rooms r ON b.room_id = r.id 
            WHERE b.hotel_id = $1
            ORDER BY b.created_at DESC
            LIMIT 1
          `, [hotelId]);
          if (recentRes.rowCount === 0) {
            await pgClient.query('COMMIT');
            return "I couldn't find any recent bookings. Please provide a booking reference in the format RDH-YYYYMMDD-XXXXXXXX.";
          }
          const b = recentRes.rows[0];
          await pgClient.query('COMMIT');
          return `Here is the status for your most recent booking:\n- **Reference**: ${b.booking_reference}\n- **Guest**: ${b.guest_name}\n- **Room**: ${b.room_number}\n- **Dates**: ${new Date(b.check_in).toLocaleDateString()} to ${new Date(b.check_out).toLocaleDateString()}\n- **Status**: ${b.status.toUpperCase()}\n- **Total Amount**: ₹${parseFloat(b.total_amount).toFixed(2)}`;
        }

        const res = await pgClient.query(`
          SELECT b.booking_reference, b.check_in, b.check_out, b.status, b.total_amount, g.name as guest_name, r.room_number 
          FROM bookings b 
          JOIN guests g ON b.guest_id = g.id 
          JOIN rooms r ON b.room_id = r.id 
          WHERE b.hotel_id = $1 AND b.booking_reference = $2
        `, [hotelId, ref]);

        if (res.rowCount === 0) {
          await pgClient.query('COMMIT');
          return `I couldn't find any booking matching reference ${ref}. Please check the code and try again.`;
        }

        const b = res.rows[0];
        await pgClient.query('COMMIT');
        return `Here is your booking status:\n- **Reference**: ${b.booking_reference}\n- **Guest**: ${b.guest_name}\n- **Room**: ${b.room_number}\n- **Dates**: ${new Date(b.check_in).toLocaleDateString()} to ${new Date(b.check_out).toLocaleDateString()}\n- **Status**: ${b.status.toUpperCase()}\n- **Total Amount**: ₹${parseFloat(b.total_amount).toFixed(2)}`;
      }

      case 'occupancy': {
        const roomsRes = await pgClient.query(`SELECT COUNT(*)::integer as count FROM rooms WHERE hotel_id = $1`, [hotelId]);
        const totalRooms = roomsRes.rows[0]?.count || 0;
        if (totalRooms === 0) {
          await pgClient.query('COMMIT');
          return "No verified occupancy information available.";
        }

        const occupiedRes = await pgClient.query(`
          SELECT COUNT(DISTINCT room_id)::integer as count 
          FROM bookings 
          WHERE hotel_id = $1 
            AND status NOT IN ('cancelled', 'pending') 
            AND (CURRENT_DATE >= check_in AND CURRENT_DATE < check_out)
        `, [hotelId]);
        const occupiedRooms = occupiedRes.rows[0]?.count || 0;

        const rate = totalRooms > 0 ? (occupiedRooms / totalRooms) * 100 : 0;
        await pgClient.query('COMMIT');
        return `Today's Property Occupancy Summary:\n- **Total Rooms**: ${totalRooms}\n- **Occupied Rooms**: ${occupiedRooms}\n- **Occupancy Rate**: ${rate.toFixed(1)}%`;
      }

      case 'revenue': {
        const roomsRes = await pgClient.query(`SELECT COUNT(*)::integer as count FROM rooms WHERE hotel_id = $1`, [hotelId]);
        const totalRooms = roomsRes.rows[0]?.count || 0;
        if (totalRooms === 0) {
          await pgClient.query('COMMIT');
          return "No verified revenue information available.";
        }

        const paymentsRes = await pgClient.query(`
          SELECT COALESCE(SUM(amount), 0)::double precision as sum 
          FROM payments 
          WHERE hotel_id = $1 AND status = 'completed' AND created_at::date = CURRENT_DATE
        `, [hotelId]);
        const dailyCollected = paymentsRes.rows[0]?.sum || 0;

        const bookingsRes = await pgClient.query(`
          SELECT COALESCE(SUM(total_amount), 0)::double precision as sum 
          FROM bookings 
          WHERE hotel_id = $1 AND status NOT IN ('cancelled', 'pending') AND created_at::date = CURRENT_DATE
        `, [hotelId]);
        const dailyBooked = bookingsRes.rows[0]?.sum || 0;

        await pgClient.query('COMMIT');
        return `Today's Gross Financial Revenue Report:\n- **New Bookings Revenue**: ₹${dailyBooked.toFixed(2)}\n- **Collected Payments**: ₹${dailyCollected.toFixed(2)}`;
      }

      case 'rooms': {
        const res = await pgClient.query(`
          SELECT r.room_number, r.status, rt.name as room_type 
          FROM rooms r
          JOIN room_types rt ON r.room_type_id = rt.id
          WHERE r.hotel_id = $1 
          ORDER BY r.room_number ASC
        `, [hotelId]);

        if (res.rowCount === 0) {
          await pgClient.query('COMMIT');
          return "No verified room status inventory information available.";
        }

        const lines = ['Hotel Rooms Status Inventory:'];
        res.rows.forEach(r => {
          lines.push(`- Room ${r.room_number} (${r.room_type}): **${r.status.toUpperCase()}**`);
        });
        await pgClient.query('COMMIT');
        return lines.join('\n');
      }

      case 'payments': {
        const res = await pgClient.query(`
          SELECT p.amount, p.status, p.created_at, g.name as guest_name, p.method
          FROM payments p
          JOIN bookings b ON p.booking_id = b.id
          JOIN guests g ON b.guest_id = g.id
          WHERE p.hotel_id = $1
          ORDER BY p.created_at DESC
          LIMIT 5
        `, [hotelId]);

        const lines = ['Recent Payment Transactions:'];
        res.rows.forEach(p => {
          lines.push(`- Guest: ${p.guest_name} | Amount: ₹${parseFloat(p.amount).toFixed(2)} | Method: ${p.method || 'Unknown'} | Status: **${p.status.toUpperCase()}** (${new Date(p.created_at).toLocaleDateString()})`);
        });
        await pgClient.query('COMMIT');
        return lines.join('\n');
      }

      case 'vip_guests': {
        const res = await pgClient.query(`
          SELECT g.name, g.phone, SUM(b.total_amount) as total_spent 
          FROM guests g 
          JOIN bookings b ON b.guest_id = g.id 
          WHERE b.hotel_id = $1 AND b.status != 'cancelled' 
          GROUP BY g.id, g.name, g.phone 
          HAVING SUM(b.total_amount) >= 10000 
          ORDER BY total_spent DESC
          LIMIT 5
        `, [hotelId]);

        if (res.rowCount === 0) {
          await pgClient.query('COMMIT');
          return "There are no guests marked as VIP (with total spending exceeding ₹10,000) at this property yet.";
        }

        const lines = ['Active VIP Guests Leaderboard (Spending >= ₹10,000):'];
        res.rows.forEach((g, idx) => {
          lines.push(`${idx + 1}. **${g.name}** (${g.phone || 'No phone'}) - Total Spent: ₹${parseFloat(g.total_spent).toFixed(2)}`);
        });
        await pgClient.query('COMMIT');
        return lines.join('\n');
      }

      default:
        await pgClient.query('COMMIT');
        return 'No structured database records retrieved.';
    }
  } catch (err) {
    await pgClient.query('ROLLBACK');
    console.error('[executeStructuredQuery Failed]:', err);
    throw err;
  } finally {
    pgClient.release();
  }
}

/**
 * Checks if the highest RAG similarity score matches low-confidence criteria.
 * Returns true if similarity score is below RAG_CONFIDENCE_FLOOR (default 0.75).
 */
export function isLowConfidence(highestScore: number): boolean {
  return highestScore < RAG_CONFIDENCE_FLOOR;
}

/**
 * Automatically assigns an online (or fallback offline) staff member to a conversation,
 * switches the responder mode to human, status to waiting_for_guest, and creates an escalation notification.
 */
export async function assignHumanEscalation(hotelId: string, conversationId: string): Promise<string | null> {
  const pgClient = await db.getClient();
  try {
    await pgClient.query('BEGIN');
    await pgClient.query(`SELECT set_config('app.current_hotel_id', $1, true)`, [hotelId]);

    // Find online staff with minimum workload
    const onlineStaffRes = await pgClient.query(`
      SELECT user_id FROM staff 
      WHERE hotel_id = $1 AND status = 'online' 
      ORDER BY active_conversation_count ASC 
      LIMIT 1
    `, [hotelId]);

    let staffId: string | null = null;
    if (onlineStaffRes.rowCount && onlineStaffRes.rows[0]) {
      staffId = onlineStaffRes.rows[0].user_id;
    } else {
      // Fallback: any staff/manager of this hotel
      const anyStaffRes = await pgClient.query(`
        SELECT id FROM users 
        WHERE hotel_id = $1 AND role IN ('Receptionist', 'Staff', 'Manager') 
        LIMIT 1
      `, [hotelId]);
      if (anyStaffRes.rowCount && anyStaffRes.rows[0]) {
        staffId = anyStaffRes.rows[0].id;
      }
    }

    if (staffId) {
      // Update conversation responder_mode, assigned_staff_id, and status
      await pgClient.query(`
        UPDATE conversations 
        SET assigned_staff_id = $1, responder_mode = 'human', status = 'waiting_for_guest' 
        WHERE id = $2
      `, [staffId, conversationId]);

      // Increment staff workload count
      await pgClient.query(`
        UPDATE staff 
        SET active_conversation_count = active_conversation_count + 1 
        WHERE user_id = $1
      `, [staffId]);

      // Create notification
      const msg = `Low-confidence escalation: conversation assigned to staff member.`;
      await pgClient.query(`
        INSERT INTO notifications (hotel_id, user_id, message, type, read)
        VALUES ($1, $2, $3, 'takeover_request', FALSE)
      `, [hotelId, staffId, msg]);
    }

    await pgClient.query('COMMIT');
    return staffId;
  } catch (err) {
    await pgClient.query('ROLLBACK');
    console.error('[assignHumanEscalation Failed]:', err);
    throw err;
  } finally {
    pgClient.release();
  }
}
