import { db } from '@/lib/db/client';

export interface CampaignTargetFilter {
  vip_only?: boolean;
  min_stays?: number;
  last_visit_within_days?: number;
  min_spend?: number;
  occasion_type?: string;
  returning_only?: boolean;
  inactive_days?: number;
}

const FILTER_CONDITIONS: Record<keyof CampaignTargetFilter, string> = {
  vip_only: `g.is_vip = TRUE`,
  min_stays: `(SELECT COUNT(*) FROM bookings b2 WHERE b2.guest_id = g.id AND b2.hotel_id = g.hotel_id AND b2.status NOT IN ('cancelled', 'no_show')) >= $${/* index */ -1}`,
  last_visit_within_days: `EXISTS (SELECT 1 FROM bookings b3 WHERE b3.guest_id = g.id AND b3.hotel_id = g.hotel_id AND b3.check_in >= CURRENT_DATE - $${/* index */ -1}::integer * INTERVAL '1 day')`,
  min_spend: `(SELECT COALESCE(SUM(b4.total_amount), 0) FROM bookings b4 WHERE b4.guest_id = g.id AND b4.hotel_id = g.hotel_id AND b4.status NOT IN ('cancelled', 'no_show')) >= $${/* index */ -1}`,
  occasion_type: `g.occasion_type = $${/* index */ -1}`,
  returning_only: `(SELECT COUNT(*) FROM bookings b5 WHERE b5.guest_id = g.id AND b5.hotel_id = g.hotel_id AND b5.status NOT IN ('cancelled', 'no_show')) >= 2`,
  inactive_days: `NOT EXISTS (SELECT 1 FROM messages m JOIN conversations c ON m.conversation_id = c.id WHERE c.guest_id = g.id AND c.hotel_id = g.hotel_id AND m.timestamp >= CURRENT_DATE - $${/* index */ -1}::integer * INTERVAL '1 day')`,
};

export async function queryGuestsByFilter(
  hotelId: string,
  filter: CampaignTargetFilter
): Promise<{ id: string; name: string; phone: string | null; email: string | null }[]> {
  const conditions: string[] = [];
  const params: any[] = [];
  let paramIndex = 1;

  if (filter.vip_only) {
    conditions.push(`g.is_vip = TRUE`);
  }

  if (filter.min_stays !== undefined && filter.min_stays > 0) {
    conditions.push(`(SELECT COUNT(*) FROM bookings b2 WHERE b2.guest_id = g.id AND b2.hotel_id = g.hotel_id AND b2.status NOT IN ('cancelled', 'no_show')) >= $${paramIndex}`);
    params.push(filter.min_stays);
    paramIndex++;
  }

  if (filter.last_visit_within_days !== undefined) {
    conditions.push(`EXISTS (SELECT 1 FROM bookings b3 WHERE b3.guest_id = g.id AND b3.hotel_id = g.hotel_id AND b3.check_in >= CURRENT_DATE - $${paramIndex}::integer * INTERVAL '1 day')`);
    params.push(filter.last_visit_within_days);
    paramIndex++;
  }

  if (filter.min_spend !== undefined && filter.min_spend > 0) {
    conditions.push(`(SELECT COALESCE(SUM(b4.total_amount), 0) FROM bookings b4 WHERE b4.guest_id = g.id AND b4.hotel_id = g.hotel_id AND b4.status NOT IN ('cancelled', 'no_show')) >= $${paramIndex}`);
    params.push(filter.min_spend);
    paramIndex++;
  }

  if (filter.occasion_type) {
    conditions.push(`g.occasion_type = $${paramIndex}`);
    params.push(filter.occasion_type);
    paramIndex++;
  }

  if (filter.returning_only) {
    conditions.push(`(SELECT COUNT(*) FROM bookings b5 WHERE b5.guest_id = g.id AND b5.hotel_id = g.hotel_id AND b5.status NOT IN ('cancelled', 'no_show')) >= 2`);
  }

  if (filter.inactive_days !== undefined && filter.inactive_days > 0) {
    conditions.push(`NOT EXISTS (SELECT 1 FROM messages m JOIN conversations c ON m.conversation_id = c.id WHERE c.guest_id = g.id AND c.hotel_id = g.hotel_id AND m.timestamp >= CURRENT_DATE - $${paramIndex}::integer * INTERVAL '1 day')`);
    params.push(filter.inactive_days);
    paramIndex++;
  }

  const whereClause = conditions.length > 0 ? `AND ${conditions.join(' AND ')}` : '';

  const sql = `
    SELECT g.id, g.name, g.phone, g.email
    FROM guests g
    WHERE g.hotel_id = $${paramIndex}
    ${whereClause}
    ORDER BY g.name ASC
  `;
  params.push(hotelId);

  const result = await db.tenantQuery(hotelId, sql, params);
  return result.rows;
}

export async function estimateCampaignReach(
  hotelId: string,
  filter: CampaignTargetFilter
): Promise<{ estimated_reach: number }> {
  const conditions: string[] = [];
  const params: any[] = [];
  let paramIndex = 1;

  if (filter.vip_only) {
    conditions.push(`g.is_vip = TRUE`);
  }

  if (filter.min_stays !== undefined && filter.min_stays > 0) {
    conditions.push(`(SELECT COUNT(*) FROM bookings b2 WHERE b2.guest_id = g.id AND b2.hotel_id = g.hotel_id AND b2.status NOT IN ('cancelled', 'no_show')) >= $${paramIndex}`);
    params.push(filter.min_stays);
    paramIndex++;
  }

  if (filter.last_visit_within_days !== undefined) {
    conditions.push(`EXISTS (SELECT 1 FROM bookings b3 WHERE b3.guest_id = g.id AND b3.hotel_id = g.hotel_id AND b3.check_in >= CURRENT_DATE - $${paramIndex}::integer * INTERVAL '1 day')`);
    params.push(filter.last_visit_within_days);
    paramIndex++;
  }

  if (filter.min_spend !== undefined && filter.min_spend > 0) {
    conditions.push(`(SELECT COALESCE(SUM(b4.total_amount), 0) FROM bookings b4 WHERE b4.guest_id = g.id AND b4.hotel_id = g.hotel_id AND b4.status NOT IN ('cancelled', 'no_show')) >= $${paramIndex}`);
    params.push(filter.min_spend);
    paramIndex++;
  }

  if (filter.occasion_type) {
    conditions.push(`g.occasion_type = $${paramIndex}`);
    params.push(filter.occasion_type);
    paramIndex++;
  }

  if (filter.returning_only) {
    conditions.push(`(SELECT COUNT(*) FROM bookings b5 WHERE b5.guest_id = g.id AND b5.hotel_id = g.hotel_id AND b5.status NOT IN ('cancelled', 'no_show')) >= 2`);
  }

  if (filter.inactive_days !== undefined && filter.inactive_days > 0) {
    conditions.push(`NOT EXISTS (SELECT 1 FROM messages m JOIN conversations c ON m.conversation_id = c.id WHERE c.guest_id = g.id AND c.hotel_id = g.hotel_id AND m.timestamp >= CURRENT_DATE - $${paramIndex}::integer * INTERVAL '1 day')`);
    params.push(filter.inactive_days);
    paramIndex++;
  }

  const whereClause = conditions.length > 0 ? `AND ${conditions.join(' AND ')}` : '';

  const sql = `
    SELECT COUNT(*) as count
    FROM guests g
    WHERE g.hotel_id = $${paramIndex}
    ${whereClause}
  `;
  params.push(hotelId);

  const result = await db.tenantQuery(hotelId, sql, params);
  return { estimated_reach: parseInt(result.rows[0]?.count || '0', 10) };
}
