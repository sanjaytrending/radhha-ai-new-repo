import { db } from '@/lib/db/client';

export interface GuestPreferences {
  id: string;
  guest_id: string;
  hotel_id: string;
  food_preferences: string[];
  language_preference: string;
  room_choice: string | null;
  bed_type: string | null;
  floor_preference: string | null;
  special_requests: string | null;
  updated_at: string;
}

export interface GuestOccasion {
  id: string;
  guest_id: string;
  hotel_id: string;
  occasion_type: 'birthday' | 'anniversary' | 'honeymoon' | 'wedding' | 'graduation' | 'other';
  occasion_date: string;
  description: string | null;
  created_at: string;
}

export interface GuestSentimentLog {
  id: string;
  guest_id: string;
  hotel_id: string;
  conversation_id: string | null;
  sentiment: 'positive' | 'neutral' | 'negative' | 'angry' | 'satisfied';
  confidence: number;
  source: 'ai' | 'manual' | 'feedback';
  message: string | null;
  created_at: string;
}

export interface Guest360 {
  guest: {
    id: string;
    name: string;
    email: string | null;
    phone: string | null;
    created_at: string;
  };
  preferences: GuestPreferences | null;
  occasions: GuestOccasion[];
  sentiment_history: GuestSentimentLog[];
  bookings: any[];
  conversation_summary: {
    total: number;
    last_interaction: string | null;
  };
}

export async function getOrCreateGuestPreferences(
  hotelId: string,
  guestId: string
): Promise<GuestPreferences> {
  const result = await db.tenantQuery(
    hotelId,
    `INSERT INTO guest_preferences (guest_id, hotel_id)
     VALUES ($1, $2)
     ON CONFLICT (guest_id, hotel_id)
     DO UPDATE SET updated_at = guest_preferences.updated_at
     RETURNING *`,
    [guestId, hotelId]
  );
  return result.rows[0];
}

export async function updateGuestPreferences(
  hotelId: string,
  guestId: string,
  data: {
    food_preferences?: string[];
    language_preference?: string;
    room_choice?: string;
    bed_type?: string;
    floor_preference?: string;
    special_requests?: string;
  }
): Promise<GuestPreferences> {
  const sets: string[] = [];
  const params: any[] = [];
  let idx = 1;

  if (data.food_preferences !== undefined) {
    sets.push(`food_preferences = $${idx++}`);
    params.push(data.food_preferences);
  }
  if (data.language_preference !== undefined) {
    sets.push(`language_preference = $${idx++}`);
    params.push(data.language_preference);
  }
  if (data.room_choice !== undefined) {
    sets.push(`room_choice = $${idx++}`);
    params.push(data.room_choice);
  }
  if (data.bed_type !== undefined) {
    sets.push(`bed_type = $${idx++}`);
    params.push(data.bed_type);
  }
  if (data.floor_preference !== undefined) {
    sets.push(`floor_preference = $${idx++}`);
    params.push(data.floor_preference);
  }
  if (data.special_requests !== undefined) {
    sets.push(`special_requests = $${idx++}`);
    params.push(data.special_requests);
  }

  if (sets.length === 0) {
    return getOrCreateGuestPreferences(hotelId, guestId);
  }

  sets.push(`updated_at = CURRENT_TIMESTAMP`);
  params.push(guestId, hotelId);

  const result = await db.tenantQuery(
    hotelId,
    `UPDATE guest_preferences
     SET ${sets.join(', ')}
     WHERE guest_id = $${idx++} AND hotel_id = $${idx}
     RETURNING *`,
    params
  );

  if (result.rowCount === 0) {
    const created = await db.tenantQuery(
      hotelId,
      `INSERT INTO guest_preferences (guest_id, hotel_id, food_preferences, language_preference, room_choice, bed_type, floor_preference, special_requests)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING *`,
      [
        guestId,
        hotelId,
        data.food_preferences ?? '{}',
        data.language_preference ?? 'en',
        data.room_choice ?? null,
        data.bed_type ?? null,
        data.floor_preference ?? null,
        data.special_requests ?? null,
      ]
    );
    return created.rows[0];
  }

  return result.rows[0];
}

/**
 * Persists AI-extracted guest preferences (parsed by the agent during a turn and
 * held in the conversation context) into the durable CRM guest_preferences record.
 *
 * Maps the agent's in-memory preference keys onto the existing CRM columns and
 * reuses updateGuestPreferences — no schema change, no new table. Only mapped,
 * non-empty fields are written so existing values are never clobbered with blanks.
 * Returns the number of fields persisted (0 if nothing to write). Never throws
 * on caller's behalf — callers on hot paths should still guard.
 */
export async function persistExtractedPreferences(
  hotelId: string,
  guestId: string,
  extracted: Record<string, any>
): Promise<number> {
  if (!extracted || typeof extracted !== 'object') return 0;

  const update: {
    food_preferences?: string[];
    language_preference?: string;
    bed_type?: string;
    floor_preference?: string;
    special_requests?: string;
  } = {};

  if (extracted.bed_type) update.bed_type = String(extracted.bed_type);
  if (extracted.floor) update.floor_preference = String(extracted.floor);
  if (extracted.diet) update.food_preferences = [String(extracted.diet)];
  if (extracted.language) update.language_preference = String(extracted.language);

  // Fold preferences that have no dedicated column into a compact, structured
  // special_requests note (smoking / view / accessibility / guest counts).
  const noteBits: string[] = [];
  if (extracted.smoking) noteBits.push(`smoking=${extracted.smoking}`);
  if (extracted.view) noteBits.push(`view=${extracted.view}`);
  if (extracted.accessibility) noteBits.push(`accessibility=${extracted.accessibility}`);
  if (extracted.guests) noteBits.push(`guests=${extracted.guests}`);
  if (extracted.children) noteBits.push(`children=${extracted.children}`);
  if (noteBits.length > 0) update.special_requests = `AI-extracted: ${noteBits.join(', ')}`;

  const fieldCount = Object.keys(update).length;
  if (fieldCount === 0) return 0;

  await updateGuestPreferences(hotelId, guestId, update);
  return fieldCount;
}

export async function addGuestOccasion(
  hotelId: string,
  guestId: string,
  occasionType: 'birthday' | 'anniversary' | 'honeymoon' | 'wedding' | 'graduation' | 'other',
  occasionDate: string,
  description?: string
): Promise<GuestOccasion> {
  const result = await db.tenantQuery(
    hotelId,
    `INSERT INTO guest_occasions (guest_id, hotel_id, occasion_type, occasion_date, description)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING *`,
    [guestId, hotelId, occasionType, occasionDate, description ?? null]
  );
  return result.rows[0];
}

export async function getGuestOccasions(
  hotelId: string,
  guestId: string
): Promise<GuestOccasion[]> {
  const result = await db.tenantQuery(
    hotelId,
    `SELECT * FROM guest_occasions
     WHERE guest_id = $1 AND hotel_id = $2
     ORDER BY occasion_date DESC`,
    [guestId, hotelId]
  );
  return result.rows;
}

export async function deleteGuestOccasion(
  hotelId: string,
  occasionId: string
): Promise<boolean> {
  const result = await db.tenantQuery(
    hotelId,
    `DELETE FROM guest_occasions WHERE id = $1 AND hotel_id = $2`,
    [occasionId, hotelId]
  );
  return (result.rowCount ?? 0) > 0;
}

export async function getUpcomingOccasions(
  hotelId: string,
  withinDays: number
): Promise<(GuestOccasion & { guest_name: string; guest_phone: string | null; guest_email: string | null })[]> {
  const result = await db.tenantQuery(
    hotelId,
    `SELECT o.*, g.name AS guest_name, g.phone AS guest_phone, g.email AS guest_email
     FROM guest_occasions o
     JOIN guests g ON g.id = o.guest_id AND g.hotel_id = o.hotel_id
     WHERE o.hotel_id = $1
       AND o.occasion_date >= CURRENT_DATE
       AND o.occasion_date <= CURRENT_DATE + $2::INTERVAL
     ORDER BY o.occasion_date ASC`,
    [hotelId, `${withinDays} days`]
  );
  return result.rows;
}

export async function logSentiment(
  hotelId: string,
  guestId: string,
  conversationId: string | null,
  sentiment: 'positive' | 'neutral' | 'negative' | 'angry' | 'satisfied',
  confidence: number,
  source: 'ai' | 'manual' | 'feedback',
  message?: string
): Promise<GuestSentimentLog> {
  const result = await db.tenantQuery(
    hotelId,
    `INSERT INTO guest_sentiment_logs (guest_id, hotel_id, conversation_id, sentiment, confidence, source, message)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     RETURNING *`,
    [guestId, hotelId, conversationId, sentiment, confidence, source, message ?? null]
  );
  return result.rows[0];
}

export async function getGuestSentimentHistory(
  hotelId: string,
  guestId: string,
  limit: number = 50
): Promise<GuestSentimentLog[]> {
  const result = await db.tenantQuery(
    hotelId,
    `SELECT * FROM guest_sentiment_logs
     WHERE guest_id = $1 AND hotel_id = $2
     ORDER BY created_at DESC
     LIMIT $3`,
    [guestId, hotelId, limit]
  );
  return result.rows;
}

export async function getGuest360(
  hotelId: string,
  guestId: string
): Promise<Guest360 | null> {
  return db.tenantTransaction(hotelId, async (client) => {
    const guestRes = await client.query(
      `SELECT id, name, email, phone, created_at FROM guests WHERE id = $1 AND hotel_id = $2`,
      [guestId, hotelId]
    );
    if (guestRes.rowCount === 0) return null;
    const guest = guestRes.rows[0];

    const prefsRes = await client.query(
      `SELECT * FROM guest_preferences WHERE guest_id = $1 AND hotel_id = $2`,
      [guestId, hotelId]
    );
    const preferences = (prefsRes.rowCount ?? 0) > 0 ? prefsRes.rows[0] : null;

    const occasionsRes = await client.query(
      `SELECT * FROM guest_occasions WHERE guest_id = $1 AND hotel_id = $2 ORDER BY occasion_date DESC`,
      [guestId, hotelId]
    );
    const occasions = occasionsRes.rows;

    const sentimentRes = await client.query(
      `SELECT * FROM guest_sentiment_logs WHERE guest_id = $1 AND hotel_id = $2 ORDER BY created_at DESC LIMIT 100`,
      [guestId, hotelId]
    );
    const sentiment_history = sentimentRes.rows;

    const bookingsRes = await client.query(
      `SELECT id, booking_reference, check_in, check_out, status, total_amount, created_at
       FROM bookings WHERE guest_id = $1 AND hotel_id = $2 ORDER BY created_at DESC`,
      [guestId, hotelId]
    );
    const bookings = bookingsRes.rows;

    const convSummaryRes = await client.query(
      `SELECT COUNT(*)::int AS total, MAX(updated_at) AS last_interaction
       FROM conversations WHERE guest_id = $1 AND hotel_id = $2`,
      [guestId, hotelId]
    );
    const conversation_summary = {
      total: convSummaryRes.rows[0]?.total ?? 0,
      last_interaction: convSummaryRes.rows[0]?.last_interaction ?? null,
    };

    return {
      guest,
      preferences,
      occasions,
      sentiment_history,
      bookings,
      conversation_summary,
    };
  });
}

export async function searchGuestsWithCRM(
  hotelId: string,
  query: string
): Promise<any[]> {
  const searchPattern = `%${query}%`;
  const result = await db.tenantQuery(
    hotelId,
    `SELECT
       g.id, g.name, g.email, g.phone, g.created_at,
       gp.food_preferences, gp.language_preference, gp.room_choice, gp.bed_type,
       COUNT(DISTINCT b.id) AS total_bookings,
       COUNT(DISTINCT c.id) AS total_conversations,
       MAX(GREATEST(COALESCE(b.created_at, g.created_at), COALESCE(c.updated_at, g.created_at))) AS last_activity
     FROM guests g
     LEFT JOIN guest_preferences gp ON gp.guest_id = g.id AND gp.hotel_id = g.hotel_id
     LEFT JOIN bookings b ON b.guest_id = g.id AND b.hotel_id = g.hotel_id
     LEFT JOIN conversations c ON c.guest_id = g.id AND c.hotel_id = g.hotel_id
     WHERE g.hotel_id = $1
       AND (g.name ILIKE $2 OR g.phone ILIKE $2 OR g.email ILIKE $2)
     GROUP BY g.id, g.name, g.email, g.phone, g.created_at, gp.food_preferences, gp.language_preference, gp.room_choice, gp.bed_type
     ORDER BY g.created_at DESC
     LIMIT 50`,
    [hotelId, searchPattern]
  );
  return result.rows;
}

export async function getBirthdayGuests(
  hotelId: string,
  date: string
): Promise<any[]> {
  const result = await db.tenantQuery(
    hotelId,
    `SELECT g.id, g.name, g.email, g.phone, o.occasion_date, o.description
     FROM guest_occasions o
     JOIN guests g ON g.id = o.guest_id AND g.hotel_id = o.hotel_id
     WHERE o.hotel_id = $1
       AND o.occasion_type = 'birthday'
       AND o.occasion_date = $2::DATE
     ORDER BY g.name ASC`,
    [hotelId, date]
  );
  return result.rows;
}
