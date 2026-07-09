import { db } from '@/lib/db/client';

export interface SegmentCriteria {
  min_stays?: number;
  min_spend?: number;
  last_visit_days?: number;
  vip_only?: boolean;
  occasion_type?: string;
  returning_only?: boolean;
  booking_source?: string;
  guest_type?: 'business' | 'couple' | 'family';
  min_bookings?: number;
  created_after?: string;
  created_before?: string;
}

export interface GuestSegment {
  id: string;
  hotel_id: string;
  name: string;
  description: string | null;
  criteria: SegmentCriteria;
  is_dynamic: boolean;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface GuestSegmentMember {
  id: string;
  segment_id: string;
  guest_id: string;
  hotel_id: string;
  created_at: string;
  guest_name?: string;
  guest_email?: string;
}

export async function createSegment(
  hotelId: string,
  data: {
    name: string;
    description?: string;
    criteria: SegmentCriteria;
    is_dynamic?: boolean;
    created_by?: string;
  }
): Promise<GuestSegment> {
  const result = await db.tenantQuery(
    hotelId,
    `INSERT INTO guest_segments (hotel_id, name, description, criteria, is_dynamic, created_by)
     VALUES ($1, $2, $3, $4, $5, $6)
     RETURNING *`,
    [
      hotelId,
      data.name,
      data.description ?? null,
      JSON.stringify(data.criteria),
      data.is_dynamic ?? true,
      data.created_by ?? null,
    ]
  );
  return result.rows[0];
}

export async function updateSegment(
  segmentId: string,
  data: {
    name?: string;
    description?: string;
    criteria?: SegmentCriteria;
    is_dynamic?: boolean;
  }
): Promise<GuestSegment> {
  const sets: string[] = [];
  const params: any[] = [];
  let idx = 1;

  if (data.name !== undefined) { sets.push(`name = $${idx++}`); params.push(data.name); }
  if (data.description !== undefined) { sets.push(`description = $${idx++}`); params.push(data.description); }
  if (data.criteria !== undefined) { sets.push(`criteria = $${idx++}`); params.push(JSON.stringify(data.criteria)); }
  if (data.is_dynamic !== undefined) { sets.push(`is_dynamic = $${idx++}`); params.push(data.is_dynamic); }

  if (sets.length === 0) {
    throw new Error('No fields to update');
  }

  sets.push(`updated_at = CURRENT_TIMESTAMP`);
  params.push(segmentId);

  const result = await db.tenantQuery(
    null as any,
    `UPDATE guest_segments SET ${sets.join(', ')} WHERE id = $${idx} RETURNING *`,
    params
  );

  if (!result.rowCount || result.rowCount === 0) {
    throw new Error('Segment not found');
  }
  return result.rows[0];
}

function buildSegmentSQL(criteria: SegmentCriteria, hotelId: string, idxStart: number = 1): { sql: string; params: any[] } {
  const conditions: string[] = [];
  const params: any[] = [hotelId];
  let idx = idxStart + 1;

  conditions.push(`g.hotel_id = $${idxStart}`);

  if (criteria.min_stays !== undefined) {
    conditions.push(`
      (SELECT COUNT(*) FROM bookings b
       WHERE b.guest_id = g.id AND b.hotel_id = g.hotel_id AND b.status = 'confirmed')
      >= $${idx}
    `);
    params.push(criteria.min_stays);
    idx++;
  }

  if (criteria.min_spend !== undefined) {
    conditions.push(`
      (SELECT COALESCE(SUM(b.total_amount), 0) FROM bookings b
       WHERE b.guest_id = g.id AND b.hotel_id = g.hotel_id AND b.status = 'confirmed')
      >= $${idx}
    `);
    params.push(criteria.min_spend);
    idx++;
  }

  if (criteria.min_bookings !== undefined) {
    conditions.push(`
      (SELECT COUNT(*) FROM bookings b
       WHERE b.guest_id = g.id AND b.hotel_id = g.hotel_id)
      >= $${idx}
    `);
    params.push(criteria.min_bookings);
    idx++;
  }

  if (criteria.last_visit_days !== undefined) {
    conditions.push(`
      COALESCE(
        (SELECT MAX(b.check_in) FROM bookings b
         WHERE b.guest_id = g.id AND b.hotel_id = g.hotel_id),
        g.created_at::DATE
      ) >= CURRENT_DATE - $${idx}::INTERVAL
    `);
    params.push(`${criteria.last_visit_days} days`);
    idx++;
  }

  if (criteria.returning_only) {
    conditions.push(`
      (SELECT COUNT(*) FROM bookings b
       WHERE b.guest_id = g.id AND b.hotel_id = g.hotel_id)
      >= 2
    `);
  }

  if (criteria.vip_only) {
    conditions.push(`
      EXISTS (
        SELECT 1 FROM loyalty_points lp
        WHERE lp.guest_id = g.id AND lp.hotel_id = g.hotel_id
        AND lp.current_tier_id IS NOT NULL
        AND lp.points_balance >= 1000
      )
    `);
  }

  if (criteria.occasion_type) {
    conditions.push(`
      EXISTS (
        SELECT 1 FROM guest_occasions go
        WHERE go.guest_id = g.id AND go.hotel_id = g.hotel_id
        AND go.occasion_type = $${idx}
      )
    `);
    params.push(criteria.occasion_type);
    idx++;
  }

  if (criteria.booking_source) {
    conditions.push(`
      EXISTS (
        SELECT 1 FROM bookings b
        WHERE b.guest_id = g.id AND b.hotel_id = g.hotel_id
        AND b.source = $${idx}
      )
    `);
    params.push(criteria.booking_source);
    idx++;
  }

  if (criteria.created_after) {
    conditions.push(`g.created_at >= $${idx}::TIMESTAMP`);
    params.push(criteria.created_after);
    idx++;
  }

  if (criteria.created_before) {
    conditions.push(`g.created_at <= $${idx}::TIMESTAMP`);
    params.push(criteria.created_before);
    idx++;
  }

  const whereClause = conditions.length > 0 ? conditions.join(' AND ') : 'TRUE';
  return { sql: whereClause, params };
}

export async function evaluateSegment(
  hotelId: string,
  segmentId: string
): Promise<number> {
  const segmentRes = await db.tenantQuery(
    hotelId,
    `SELECT * FROM guest_segments WHERE id = $1 AND hotel_id = $2`,
    [segmentId, hotelId]
  );

  if (!segmentRes.rowCount || segmentRes.rowCount === 0) {
    throw new Error('Segment not found');
  }

  const segment = segmentRes.rows[0];
  const criteria = segment.criteria as SegmentCriteria;
  const { sql, params } = buildSegmentSQL(criteria, hotelId);

  const fullQuery = `
    SELECT g.id FROM guests g WHERE ${sql}
  `;

  const matched = await db.tenantQuery(hotelId, fullQuery, params);
  const guestIds = matched.rows.map((r: any) => r.id);

  await db.tenantTransaction(hotelId, async (client) => {
    await client.query(
      `DELETE FROM guest_segment_members WHERE segment_id = $1`,
      [segmentId]
    );

    for (const guestId of guestIds) {
      await client.query(
        `INSERT INTO guest_segment_members (segment_id, guest_id, hotel_id)
         VALUES ($1, $2, $3)
         ON CONFLICT DO NOTHING`,
        [segmentId, guestId, hotelId]
      );
    }
  });

  return guestIds.length;
}

export async function getSegmentGuests(
  segmentId: string
): Promise<GuestSegmentMember[]> {
  const result = await db.tenantQuery(
    null as any,
    `SELECT gsm.*, g.name AS guest_name, g.email AS guest_email
     FROM guest_segment_members gsm
     JOIN guests g ON g.id = gsm.guest_id
     WHERE gsm.segment_id = $1
     ORDER BY g.name ASC`,
    [segmentId]
  );
  return result.rows;
}

export async function getGuestSegments(
  guestId: string
): Promise<(GuestSegment & { segment_name: string })[]> {
  const result = await db.tenantQuery(
    null as any,
    `SELECT gs.*, gs.name AS segment_name
     FROM guest_segments gs
     JOIN guest_segment_members gsm ON gsm.segment_id = gs.id
     WHERE gsm.guest_id = $1
     ORDER BY gs.name ASC`,
    [guestId]
  );
  return result.rows;
}

export async function autoSegmentGuests(
  hotelId: string
): Promise<{ segment_id: string; segment_name: string; matched: number }[]> {
  const segments = await db.tenantQuery(
    hotelId,
    `SELECT * FROM guest_segments WHERE hotel_id = $1 AND is_dynamic = true`,
    [hotelId]
  );

  const results: { segment_id: string; segment_name: string; matched: number }[] = [];

  for (const segment of segments.rows) {
    const count = await evaluateSegment(hotelId, segment.id);
    results.push({ segment_id: segment.id, segment_name: segment.name, matched: count });
  }

  return results;
}

export async function getSegmentsWithCount(
  hotelId: string
): Promise<(GuestSegment & { member_count: number })[]> {
  const result = await db.tenantQuery(
    hotelId,
    `SELECT gs.*,
       (SELECT COUNT(*) FROM guest_segment_members gsm WHERE gsm.segment_id = gs.id) AS member_count
     FROM guest_segments gs
     WHERE gs.hotel_id = $1
     ORDER BY gs.created_at DESC`,
    [hotelId]
  );
  return result.rows;
}

export async function deleteSegment(
  segmentId: string
): Promise<boolean> {
  const result = await db.tenantQuery(
    null as any,
    `DELETE FROM guest_segments WHERE id = $1`,
    [segmentId]
  );
  return (result.rowCount ?? 0) > 0;
}
