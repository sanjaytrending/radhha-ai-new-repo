import { db } from '@/lib/db/client';

export interface LoyaltyTier {
  id: string;
  hotel_id: string;
  name: string;
  tier_level: number;
  min_points: number;
  min_stays: number;
  min_spend: number;
  benefits: Record<string, any>;
  multiplier: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface LoyaltyPoints {
  id: string;
  hotel_id: string;
  guest_id: string;
  points_balance: number;
  lifetime_points: number;
  current_tier_id: string | null;
  current_tier?: LoyaltyTier | null;
  enrolled_at: string;
  updated_at: string;
}

export interface LoyaltyTransaction {
  id: string;
  hotel_id: string;
  guest_id: string;
  points: number;
  transaction_type: 'earn' | 'redeem' | 'expire' | 'adjust' | 'bonus' | 'referral';
  reference_type: string | null;
  reference_id: string | null;
  description: string | null;
  created_at: string;
}

export async function enrollGuest(
  hotelId: string,
  guestId: string
): Promise<LoyaltyPoints> {
  const defaultTier = await db.tenantQuery(
    hotelId,
    `SELECT id FROM loyalty_tiers
     WHERE hotel_id = $1 AND tier_level = 1 AND is_active = true
     ORDER BY min_points ASC LIMIT 1`,
    [hotelId]
  );

  const tierId = defaultTier.rowCount && defaultTier.rowCount > 0 ? defaultTier.rows[0].id : null;

  const result = await db.tenantQuery(
    hotelId,
    `INSERT INTO loyalty_points (hotel_id, guest_id, current_tier_id)
     VALUES ($1, $2, $3)
     ON CONFLICT (hotel_id, guest_id)
     DO UPDATE SET updated_at = CURRENT_TIMESTAMP
     RETURNING *`,
    [hotelId, guestId, tierId]
  );

  return result.rows[0];
}

export async function awardPoints(
  hotelId: string,
  guestId: string,
  points: number,
  type: 'earn' | 'bonus' | 'referral',
  reference?: { type: string; id: string }
): Promise<LoyaltyPoints> {
  const lp = await db.tenantTransaction(hotelId, async (client) => {
    const pointsRes = await client.query(
      `INSERT INTO loyalty_points (hotel_id, guest_id, points_balance, lifetime_points)
       VALUES ($1, $2, $3, $3)
       ON CONFLICT (hotel_id, guest_id)
       DO UPDATE SET
         points_balance = loyalty_points.points_balance + $3,
         lifetime_points = loyalty_points.lifetime_points + $3,
         updated_at = CURRENT_TIMESTAMP
       RETURNING *`,
      [hotelId, guestId, points]
    );

    await client.query(
      `INSERT INTO loyalty_transactions (hotel_id, guest_id, points, transaction_type, reference_type, reference_id)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [hotelId, guestId, points, type, reference?.type ?? null, reference?.id ?? null]
    );

    return pointsRes.rows[0];
  });

  await evaluateTier(hotelId, guestId);
  return lp;
}

/**
 * Points earned for a given spend amount. Default earn rate is 1 point per
 * whole currency unit (configurable via LOYALTY_POINTS_PER_UNIT). Rounded down.
 */
export function pointsForAmount(amount: number): number {
  const rate = parseFloat(process.env.LOYALTY_POINTS_PER_UNIT || '1');
  const points = Math.floor((Number(amount) || 0) * rate);
  return points > 0 ? points : 0;
}

/**
 * Auto-accrues loyalty points for a completed booking / stay. Safe to call from
 * hot paths: never throws, returns false if nothing was awarded (no guest, zero
 * amount, or an internal error). Idempotency is enforced by the caller via the
 * booking reference so the same booking is not awarded twice.
 */
export async function awardBookingPoints(
  hotelId: string,
  guestId: string | null | undefined,
  amount: number,
  bookingId: string,
  reason: 'booking' | 'stay_completed' = 'booking'
): Promise<boolean> {
  try {
    if (!guestId) return false;
    const points = pointsForAmount(amount);
    if (points <= 0) return false;

    // Idempotency guard: skip if points were already awarded for this booking + reason.
    const dup = await db.tenantQuery(
      hotelId,
      `SELECT 1 FROM loyalty_transactions
       WHERE hotel_id = $1 AND guest_id = $2 AND reference_type = $3 AND reference_id = $4
       LIMIT 1`,
      [hotelId, guestId, reason, bookingId]
    );
    if (dup.rowCount && dup.rowCount > 0) return false;

    await awardPoints(hotelId, guestId, points, 'earn', { type: reason, id: bookingId });
    return true;
  } catch {
    // Loyalty accrual must never break booking/checkout flows.
    return false;
  }
}

export async function redeemPoints(
  hotelId: string,
  guestId: string,
  points: number,
  description: string
): Promise<LoyaltyPoints | null> {
  const check = await db.tenantQuery(
    hotelId,
    `SELECT points_balance FROM loyalty_points WHERE hotel_id = $1 AND guest_id = $2`,
    [hotelId, guestId]
  );

  if (!check.rowCount || check.rowCount === 0) {
    return null;
  }

  const balance = check.rows[0].points_balance;
  if (balance < points) {
    throw new Error(`Insufficient points. Balance: ${balance}, Requested: ${points}`);
  }

  const result = await db.tenantTransaction(hotelId, async (client) => {
    const pointsRes = await client.query(
      `UPDATE loyalty_points
       SET points_balance = points_balance - $3, updated_at = CURRENT_TIMESTAMP
       WHERE hotel_id = $1 AND guest_id = $2 AND points_balance >= $3
       RETURNING *`,
      [hotelId, guestId, points]
    );

    if (!pointsRes.rowCount || pointsRes.rowCount === 0) {
      throw new Error('Failed to redeem points');
    }

    await client.query(
      `INSERT INTO loyalty_transactions (hotel_id, guest_id, points, transaction_type, description)
       VALUES ($1, $2, $3, 'redeem', $4)`,
      [hotelId, guestId, -points, description]
    );

    return pointsRes.rows[0];
  });

  return result;
}

export async function getGuestLoyalty(
  hotelId: string,
  guestId: string
): Promise<{
  points: LoyaltyPoints | null;
  tier: LoyaltyTier | null;
  nextTier: LoyaltyTier | null;
  tierProgress: number;
  pointsToNextTier: number;
} | null> {
  const pointsRes = await db.tenantQuery(
    hotelId,
    `SELECT * FROM loyalty_points WHERE hotel_id = $1 AND guest_id = $2`,
    [hotelId, guestId]
  );

  if (!pointsRes.rowCount || pointsRes.rowCount === 0) {
    return null;
  }

  const points = pointsRes.rows[0];

  let tier: LoyaltyTier | null = null;
  let nextTier: LoyaltyTier | null = null;
  let tierProgress = 100;
  let pointsToNextTier = 0;

  if (points.current_tier_id) {
    const tierRes = await db.tenantQuery(
      hotelId,
      `SELECT * FROM loyalty_tiers WHERE id = $1 AND hotel_id = $2`,
      [points.current_tier_id, hotelId]
    );
    if (tierRes.rowCount && tierRes.rowCount > 0) {
      tier = tierRes.rows[0];
    }
  }

  const nextTierRes = await db.tenantQuery(
    hotelId,
    `SELECT * FROM loyalty_tiers
     WHERE hotel_id = $1 AND is_active = true AND tier_level > COALESCE(
       (SELECT tier_level FROM loyalty_tiers WHERE id = $2), 0
     )
     ORDER BY tier_level ASC LIMIT 1`,
    [hotelId, points.current_tier_id]
  );

  if (nextTierRes.rowCount && nextTierRes.rowCount > 0) {
    const found = nextTierRes.rows[0] as LoyaltyTier;
    nextTier = found;
    const currentMin = tier?.min_points ?? 0;
    const range = found.min_points - currentMin;
    if (range > 0) {
      const earned = points.lifetime_points - currentMin;
      tierProgress = Math.min(100, Math.round((earned / range) * 100));
    }
    pointsToNextTier = Math.max(0, found.min_points - points.lifetime_points);
  }

  return { points, tier, nextTier, tierProgress, pointsToNextTier };
}

export async function getTiers(hotelId: string): Promise<LoyaltyTier[]> {
  const result = await db.tenantQuery(
    hotelId,
    `SELECT * FROM loyalty_tiers
     WHERE hotel_id = $1
     ORDER BY tier_level ASC`,
    [hotelId]
  );
  return result.rows;
}

export async function createTier(
  hotelId: string,
  data: {
    name: string;
    tier_level: number;
    min_points: number;
    min_stays?: number;
    min_spend?: number;
    benefits?: Record<string, any>;
    multiplier?: number;
  }
): Promise<LoyaltyTier> {
  const result = await db.tenantQuery(
    hotelId,
    `INSERT INTO loyalty_tiers (hotel_id, name, tier_level, min_points, min_stays, min_spend, benefits, multiplier)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
     RETURNING *`,
    [
      hotelId,
      data.name,
      data.tier_level,
      data.min_points,
      data.min_stays ?? 0,
      data.min_spend ?? 0,
      JSON.stringify(data.benefits ?? {}),
      data.multiplier ?? 1.0,
    ]
  );
  return result.rows[0];
}

export async function updateTier(
  hotelId: string,
  tierId: string,
  data: Partial<{
    name: string;
    tier_level: number;
    min_points: number;
    min_stays: number;
    min_spend: number;
    benefits: Record<string, any>;
    multiplier: number;
    is_active: boolean;
  }>
): Promise<LoyaltyTier> {
  const sets: string[] = [];
  const params: any[] = [];
  let idx = 1;

  if (data.name !== undefined) { sets.push(`name = $${idx++}`); params.push(data.name); }
  if (data.tier_level !== undefined) { sets.push(`tier_level = $${idx++}`); params.push(data.tier_level); }
  if (data.min_points !== undefined) { sets.push(`min_points = $${idx++}`); params.push(data.min_points); }
  if (data.min_stays !== undefined) { sets.push(`min_stays = $${idx++}`); params.push(data.min_stays); }
  if (data.min_spend !== undefined) { sets.push(`min_spend = $${idx++}`); params.push(data.min_spend); }
  if (data.benefits !== undefined) { sets.push(`benefits = $${idx++}`); params.push(JSON.stringify(data.benefits)); }
  if (data.multiplier !== undefined) { sets.push(`multiplier = $${idx++}`); params.push(data.multiplier); }
  if (data.is_active !== undefined) { sets.push(`is_active = $${idx++}`); params.push(data.is_active); }

  sets.push(`updated_at = CURRENT_TIMESTAMP`);
  params.push(tierId, hotelId);

  const result = await db.tenantQuery(
    hotelId,
    `UPDATE loyalty_tiers SET ${sets.join(', ')} WHERE id = $${idx++} AND hotel_id = $${idx} RETURNING *`,
    params
  );

  if (!result.rowCount || result.rowCount === 0) {
    throw new Error('Tier not found');
  }
  return result.rows[0];
}

export async function deleteTier(
  hotelId: string,
  tierId: string
): Promise<boolean> {
  const result = await db.tenantQuery(
    hotelId,
    `DELETE FROM loyalty_tiers WHERE id = $1 AND hotel_id = $2`,
    [tierId, hotelId]
  );
  return (result.rowCount ?? 0) > 0;
}

export async function evaluateTier(
  hotelId: string,
  guestId: string
): Promise<LoyaltyTier | null> {
  const stats = await db.tenantQuery(
    hotelId,
    `SELECT
       COALESCE(lp.lifetime_points, 0) AS lifetime_points,
       COUNT(DISTINCT b.id) AS total_stays,
       COALESCE(SUM(b.total_amount), 0) AS total_spend
     FROM guests g
     LEFT JOIN loyalty_points lp ON lp.guest_id = g.id AND lp.hotel_id = g.hotel_id
     LEFT JOIN bookings b ON b.guest_id = g.id AND b.hotel_id = g.hotel_id AND b.status = 'confirmed'
     WHERE g.id = $1 AND g.hotel_id = $2
     GROUP BY g.id, lp.lifetime_points`,
    [guestId, hotelId]
  );

  if (!stats.rowCount || stats.rowCount === 0) return null;

  const { lifetime_points, total_stays, total_spend } = stats.rows[0];

  const tierRes = await db.tenantQuery(
    hotelId,
    `SELECT * FROM loyalty_tiers
     WHERE hotel_id = $1 AND is_active = true
       AND lifetime_points >= min_points
       AND total_stays >= min_stays
       AND total_spend >= min_spend
     ORDER BY tier_level DESC
     LIMIT 1`,
    [hotelId]
  );

  let newTierId: string | null = null;
  if (tierRes.rowCount && tierRes.rowCount > 0) {
    newTierId = tierRes.rows[0].id;
  }

  await db.tenantQuery(
    hotelId,
    `UPDATE loyalty_points SET current_tier_id = $3, updated_at = CURRENT_TIMESTAMP
     WHERE hotel_id = $1 AND guest_id = $2`,
    [hotelId, guestId, newTierId]
  );

  return newTierId ? tierRes.rows[0] : null;
}

export async function processExpiringPoints(
  hotelId: string
): Promise<number> {
  const expired = await db.tenantQuery(
    hotelId,
    `INSERT INTO loyalty_transactions (hotel_id, guest_id, points, transaction_type, description)
     SELECT lp.hotel_id, lp.guest_id, -lp.points_balance, 'expire', 'Points expired after 365 days of inactivity'
     FROM loyalty_points lp
     WHERE lp.hotel_id = $1
       AND lp.points_balance > 0
       AND lp.updated_at < CURRENT_TIMESTAMP - INTERVAL '365 days'
     RETURNING id`,
    [hotelId]
  );

  if (expired.rowCount && expired.rowCount > 0) {
    await db.tenantQuery(
      hotelId,
      `UPDATE loyalty_points
       SET points_balance = 0, updated_at = CURRENT_TIMESTAMP
       WHERE hotel_id = $1
         AND points_balance > 0
         AND updated_at < CURRENT_TIMESTAMP - INTERVAL '365 days'`,
      [hotelId]
    );
  }

  return expired.rowCount ?? 0;
}

export async function getLoyaltyGuests(
  hotelId: string,
  options?: { tier_id?: string; search?: string; limit?: number; offset?: number }
): Promise<{ rows: (LoyaltyPoints & { guest_name: string; guest_email: string; tier_name: string | null })[]; total: number }> {
  const conditions: string[] = ['lp.hotel_id = $1'];
  const params: any[] = [hotelId];
  let idx = 2;

  if (options?.tier_id) {
    conditions.push(`lp.current_tier_id = $${idx++}`);
    params.push(options.tier_id);
  }

  if (options?.search) {
    conditions.push(`(g.name ILIKE $${idx} OR g.email ILIKE $${idx})`);
    params.push(`%${options.search}%`);
    idx++;
  }

  const where = conditions.join(' AND ');
  const limit = options?.limit ?? 50;
  const offset = options?.offset ?? 0;

  const countRes = await db.tenantQuery(
    hotelId,
    `SELECT COUNT(*)::int AS total
     FROM loyalty_points lp
     JOIN guests g ON g.id = lp.guest_id AND g.hotel_id = lp.hotel_id
     WHERE ${where}`,
    params
  );

  const result = await db.tenantQuery(
    hotelId,
    `SELECT lp.*, g.name AS guest_name, g.email AS guest_email, lt.name AS tier_name
     FROM loyalty_points lp
     JOIN guests g ON g.id = lp.guest_id AND g.hotel_id = lp.hotel_id
     LEFT JOIN loyalty_tiers lt ON lt.id = lp.current_tier_id
     WHERE ${where}
     ORDER BY lp.lifetime_points DESC
     LIMIT $${idx} OFFSET $${idx + 1}`,
    [...params, limit, offset]
  );

  return { rows: result.rows, total: countRes.rows[0]?.total ?? 0 };
}
