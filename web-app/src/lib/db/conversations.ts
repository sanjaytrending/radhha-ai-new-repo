import { db } from './client';

export interface GetConversationsOptions {
  search?: string;
  status?: string;
  page?: number;
  limit?: number;
  sortBy?: string;
  order?: 'asc' | 'desc';
}

/**
 * Centered repository function to retrieve conversations with:
 * - Direct Postgres RLS execution context
 * - Server-side search (guest name, email, phone, title)
 * - Server-side status filters (active, waiting for guest, waiting for staff, resolved, archived, all, test_dev)
 * - Sorting & pagination
 * - Dynamic deduplication: marking duplicate/test threads as is_test_dev = true
 */
export async function getConversationsForHotel(
  hotelId: string,
  options: GetConversationsOptions = {}
) {
  const search = options.search || '';
  const statusTab = options.status || 'active';
  const page = Math.max(1, options.page || 1);
  const limit = Math.max(1, options.limit || 20);
  const sortBy = options.sortBy || 'updated_at';
  const order = options.order === 'asc' ? 'ASC' : 'DESC';

  // Validate allowed sort fields
  const allowedSortFields = ['updated_at', 'created_at', 'title', 'status'];
  const finalSortField = allowedSortFields.includes(sortBy) ? `c.${sortBy}` : 'c.updated_at';

  // Base query. We fetch all matching candidates, apply deduplication/test flagging in memory,
  // and then slice for pagination to ensure correct counts.
  let baseQuery = `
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
  `;

  const params: any[] = [hotelId];

  // Apply search filter if present
  if (search.trim()) {
    baseQuery += ` AND (g.name ILIKE $2 OR g.phone ILIKE $2 OR g.email ILIKE $2 OR c.title ILIKE $2)`;
    params.push(`%${search}%`);
  }

  // Apply status tab WHERE filters
  if (statusTab === 'archived') {
    baseQuery += ` AND c.is_archived = TRUE`;
  } else if (statusTab === 'active') {
    baseQuery += ` AND c.is_archived = FALSE AND c.status IN ('new', 'active', 'ai_handling', 'human_handling')`;
  } else if (statusTab === 'waiting_for_guest') {
    baseQuery += ` AND c.is_archived = FALSE AND c.status = 'waiting_for_guest'`;
  } else if (statusTab === 'waiting_for_staff') {
    baseQuery += ` AND c.is_archived = FALSE AND c.status = 'waiting_for_staff'`;
  } else if (statusTab === 'resolved') {
    baseQuery += ` AND (c.status = 'resolved' OR c.status = 'closed')`;
  }

  // Sort and execute query
  baseQuery += ` ORDER BY c.is_pinned DESC, ${finalSortField} ${order}`;

  const dbRes = await db.tenantQuery(hotelId, baseQuery, params);
  const rows = dbRes.rows;

  // ── Deduplication / Test Thread Heuristics ──
  // Rule: Older threads from same guest with identical last message within 1 hour,
  // or guest name contains "Sanjay" (case-insensitive), are flagged as is_test_dev.
  const seenGuestMessages = new Map<string, number>(); // guestId_normalizedMsg -> lastUpdateTime
  
  // Format rows, compute is_test_dev flags
  const allConversations = rows.map((r) => {
    const lastMsgNormalized = (r.last_message || '').toLowerCase().trim();
    const guestId = r.guest_id;
    const dedupeKey = `${guestId}_${lastMsgNormalized}`;
    const lastTime = new Date(r.last_message_timestamp || r.updated_at).getTime();
    
    let isTestDev = false;

    // Guest name Sanjay check
    if (r.guest_name && r.guest_name.toLowerCase().includes('sanjay')) {
      isTestDev = true;
    } else if (r.last_message) {
      if (seenGuestMessages.has(dedupeKey)) {
        const newerTime = seenGuestMessages.get(dedupeKey)!;
        const timeDiffMinutes = Math.abs(newerTime - lastTime) / (1000 * 60);
        // If within 1 hour (60 mins), flag as duplicate
        if (timeDiffMinutes <= 60) {
          isTestDev = true;
        }
      } else {
        seenGuestMessages.set(dedupeKey, lastTime);
      }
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

  // Filter based on the selected status tab:
  // - Tab 'test_dev' -> returns ONLY is_test_dev conversations
  // - Other tabs -> EXCLUDE is_test_dev conversations (never visible by default)
  const filtered = allConversations.filter((c) => {
    if (statusTab === 'test_dev') {
      return c.is_test_dev === true;
    } else {
      return c.is_test_dev === false;
    }
  });

  // Perform paging slicing
  const totalCount = filtered.length;
  const startIndex = (page - 1) * limit;
  const paginatedConversations = filtered.slice(startIndex, startIndex + limit);

  return {
    success: true,
    conversations: paginatedConversations,
    pagination: {
      totalCount,
      page,
      limit,
      totalPages: Math.ceil(totalCount / limit)
    }
  };
}
