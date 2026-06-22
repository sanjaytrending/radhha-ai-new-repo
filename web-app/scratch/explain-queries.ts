import { Client } from 'pg';

async function runExplain() {
  const client = new Client({ connectionString: 'postgresql://postgres:password@localhost:5432/radha_ai' });
  await client.connect();

  try {
    // 1. Fetch sample IDs
    const hotelRes = await client.query('SELECT id FROM hotels LIMIT 1');
    const hotelId = hotelRes.rows[0]?.id;
    if (!hotelId) {
      console.error('No hotel found in the database!');
      await client.end();
      return;
    }
    console.log(`Using hotelId: ${hotelId}`);

    const roomRes = await client.query('SELECT id FROM rooms WHERE hotel_id = $1 LIMIT 1', [hotelId]);
    const roomId = roomRes.rows[0]?.id;
    console.log(`Using roomId: ${roomId}`);

    const guestRes = await client.query('SELECT id FROM guests WHERE hotel_id = $1 LIMIT 1', [hotelId]);
    const guestId = guestRes.rows[0]?.id;
    console.log(`Using guestId: ${guestId}`);

    const sessionRes = await client.query('SELECT session_token_hash FROM user_sessions WHERE hotel_id = $1 LIMIT 1', [hotelId]);
    const sessionTokenHash = sessionRes.rows[0]?.session_token_hash;
    console.log(`Using sessionTokenHash: ${sessionTokenHash}`);

    const checkIn = '2026-06-22';
    const checkOut = '2026-06-25';

    const queriesToExplain = [
      {
        name: 'Booking Availability Check (Unified)',
        sql: `EXPLAIN ANALYZE SELECT 
          r.id,
          (
            SELECT booking_reference 
            FROM bookings 
            WHERE hotel_id = $1 
              AND room_id = $2 
              AND status != 'cancelled'
              AND (check_in < $3 AND check_out > $4)
            LIMIT 1
          ) as booking_ref,
          (
            SELECT block_type || ': ' || coalesce(reason, '') 
            FROM room_blocks 
            WHERE hotel_id = $1
              AND room_id = $2
              AND (start_time < CAST($3 || ' 23:59:59' AS TIMESTAMP) AND end_time > CAST($4 || ' 00:00:00' AS TIMESTAMP))
            LIMIT 1
          ) as block_info
        FROM rooms r
        WHERE r.id = $2 AND r.hotel_id = $1`,
        params: [hotelId, roomId, checkOut, checkIn]
      },
      {
        name: 'Booking Creation (Insert)',
        // Note: For INSERT we use EXPLAIN (without ANALYZE to avoid inserting duplicate rows) or run it inside a rolled-back transaction.
        sql: `EXPLAIN ANALYZE INSERT INTO bookings (
          hotel_id, guest_id, room_id, booking_reference, check_in, check_out, 
          status, subtotal, tax_amount, discount_amount, total_amount, payment_status, source
        )
        VALUES ($1, $2, $3, 'REF-TEST-EXPLAIN', $4, $5, 'pending', 100, 18, 0, 118, 'pending', 'staff')
        RETURNING *`,
        params: [hotelId, guestId, roomId, checkIn, checkOut],
        isWrite: true
      },
      {
        name: 'Session Verification (Lookup)',
        sql: `EXPLAIN ANALYZE SELECT hotel_id, revoked, expires_at, last_active_at 
          FROM user_sessions 
          WHERE session_token_hash = $1
          LIMIT 1`,
        params: [sessionTokenHash || 'some-dummy-hash']
      },
      {
        name: 'Session Update (Active Time)',
        sql: `EXPLAIN ANALYZE UPDATE user_sessions 
          SET last_active_at = CURRENT_TIMESTAMP 
          WHERE session_token_hash = $1`,
        params: [sessionTokenHash || 'some-dummy-hash'],
        isWrite: true
      },
      {
        name: 'Conversation Retrieval',
        sql: `EXPLAIN ANALYZE SELECT 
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
          ORDER BY c.updated_at DESC`,
        params: [hotelId]
      },
      {
        name: 'Dashboard Stats: Occupancy Total Rooms',
        sql: `EXPLAIN ANALYZE SELECT COUNT(*) as count FROM rooms WHERE hotel_id = $1`,
        params: [hotelId]
      },
      {
        name: 'Dashboard Stats: Occupied Rooms Check',
        sql: `EXPLAIN ANALYZE SELECT COUNT(DISTINCT room_id) as count FROM bookings 
          WHERE hotel_id = $1 
            AND status NOT IN ('cancelled', 'pending') 
            AND (CURRENT_DATE >= check_in AND CURRENT_DATE < check_out)`,
        params: [hotelId]
      },
      {
        name: 'Dashboard Stats: Blocked Rooms Check',
        sql: `EXPLAIN ANALYZE SELECT COUNT(DISTINCT room_id) as count FROM room_blocks 
          WHERE hotel_id = $1 
            AND (CURRENT_TIMESTAMP >= start_time AND CURRENT_TIMESTAMP <= end_time)`,
        params: [hotelId]
      },
      {
        name: 'Dashboard Stats: Active Chats Count',
        sql: `EXPLAIN ANALYZE SELECT COUNT(*) as count FROM conversations 
          WHERE hotel_id = $1 AND status IN ('new', 'active', 'waiting_for_staff', 'human_handling')`,
        params: [hotelId]
      }
    ];

    for (const q of queriesToExplain) {
      console.log('\n------------------------------------------------------------');
      console.log(`QUERY PLAN: ${q.name}`);
      console.log('------------------------------------------------------------');
      if (q.isWrite) {
        // Run inside transaction and rollback to avoid actual mutations
        await client.query('BEGIN');
        try {
          const res = await client.query(q.sql, q.params);
          const plan = res.rows.map(r => r['QUERY PLAN']).join('\n');
          console.log(plan);
        } finally {
          await client.query('ROLLBACK');
        }
      } else {
        const res = await client.query(q.sql, q.params);
        const plan = res.rows.map(r => r['QUERY PLAN']).join('\n');
        console.log(plan);
      }
    }

  } catch (err: any) {
    console.error('Error running EXPLAIN plans:', err);
  } finally {
    await client.end();
  }
}

runExplain();
