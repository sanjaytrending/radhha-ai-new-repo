import { db } from '../db/client';
import { PricingRule } from './types';

export async function getPricingRules(hotelId: string): Promise<PricingRule[]> {
  const res = await db.tenantQuery(hotelId,
    `SELECT r.*, COALESCE(
      (SELECT jsonb_agg(jsonb_build_object('day_of_week', s.day_of_week, 'channel', s.channel,
        'time_start', s.time_start, 'time_end', s.time_end))
       FROM pricing_rule_schedules s WHERE s.rule_id = r.id AND s.is_active = TRUE),
      '[]'::jsonb
    ) as schedules
     FROM dynamic_pricing_rules r
     WHERE r.hotel_id = $1
     ORDER BY r.priority ASC`,
    [hotelId]
  );

  return res.rows.map((r: any) => ({
    id: r.id,
    name: r.name,
    ruleType: r.rule_type,
    adjustmentType: r.adjustment_type,
    adjustmentValue: parseFloat(r.adjustment_value),
    conditions: r.conditions || {},
    priority: r.priority,
    isActive: r.is_active,
    startDate: r.start_date ? (r.start_date instanceof Date ? r.start_date.toISOString().slice(0, 10) : String(r.start_date)) : null,
    endDate: r.end_date ? (r.end_date instanceof Date ? r.end_date.toISOString().slice(0, 10) : String(r.end_date)) : null,
    applicableDays: [],
    roomTypeId: r.room_type_id,
    channelIds: [],
    minStay: 1,
    maxStay: null,
    advanceBookingMin: null,
    advanceBookingMax: null,
  }));
}

export async function createPricingRule(hotelId: string, userId: string, data: {
  name: string;
  ruleType: string;
  adjustmentType: string;
  adjustmentValue: number;
  conditions?: Record<string, any>;
  priority?: number;
  roomTypeId: string;
  startDate?: string;
  endDate?: string;
}) {
  const res = await db.tenantQuery(hotelId,
    `INSERT INTO dynamic_pricing_rules (hotel_id, room_type_id, name, rule_type,
      conditions, adjustment_type, adjustment_value,
      start_date, end_date, priority)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`,
    [
      hotelId, data.roomTypeId, data.name, data.ruleType,
      JSON.stringify(data.conditions || {}), data.adjustmentType, data.adjustmentValue,
      data.startDate || null, data.endDate || null,
      data.priority || 5
    ]
  );
  return res.rows[0];
}

export async function updatePricingRule(ruleId: string, hotelId: string, data: Partial<{
  name: string;
  adjustmentType: string;
  adjustmentValue: number;
  conditions: Record<string, any>;
  priority: number;
  isActive: boolean;
  startDate: string;
  endDate: string;
}>) {
  const sets: string[] = [];
  const values: any[] = [];
  let idx = 1;

  if (data.name !== undefined) { sets.push(`name = $${idx++}`); values.push(data.name); }
  if (data.adjustmentType !== undefined) { sets.push(`adjustment_type = $${idx++}`); values.push(data.adjustmentType); }
  if (data.adjustmentValue !== undefined) { sets.push(`adjustment_value = $${idx++}`); values.push(data.adjustmentValue); }
  if (data.conditions !== undefined) { sets.push(`conditions = $${idx++}`); values.push(JSON.stringify(data.conditions)); }
  if (data.priority !== undefined) { sets.push(`priority = $${idx++}`); values.push(data.priority); }
  if (data.isActive !== undefined) { sets.push(`is_active = $${idx++}`); values.push(data.isActive); }
  if (data.startDate !== undefined) { sets.push(`start_date = $${idx++}`); values.push(data.startDate); }
  if (data.endDate !== undefined) { sets.push(`end_date = $${idx++}`); values.push(data.endDate); }
  sets.push('updated_at = CURRENT_TIMESTAMP');

  values.push(ruleId, hotelId);
  const res = await db.tenantQuery(hotelId,
    `UPDATE dynamic_pricing_rules SET ${sets.join(', ')} WHERE id = $${idx++} AND hotel_id = $${idx} RETURNING *`,
    [...values, ruleId, hotelId]
  );
  return res.rows[0];
}

export async function deletePricingRule(ruleId: string, hotelId: string) {
  await db.tenantQuery(hotelId,
    'DELETE FROM pricing_rule_schedules WHERE rule_id = $1',
    [ruleId]
  );
  await db.tenantQuery(hotelId,
    'DELETE FROM dynamic_pricing_rules WHERE id = $1 AND hotel_id = $2',
    [ruleId, hotelId]
  );
  return { success: true };
}

export async function togglePricingRule(ruleId: string, hotelId: string, isActive: boolean) {
  const res = await db.tenantQuery(hotelId,
    `UPDATE dynamic_pricing_rules SET is_active = $1, updated_at = CURRENT_TIMESTAMP
     WHERE id = $2 AND hotel_id = $3 RETURNING *`,
    [isActive, ruleId, hotelId]
  );
  return res.rows[0];
}

export async function evaluatePricingRules(hotelId: string, dateStr: string, roomTypeId?: string) {
  const rules = await db.tenantQuery(hotelId,
    `SELECT r.* FROM dynamic_pricing_rules r
     WHERE r.hotel_id = $1 AND r.is_active = TRUE
     ${roomTypeId ? 'AND (r.room_type_id IS NULL OR r.room_type_id = $2)' : ''}
     ORDER BY r.priority ASC`,
    roomTypeId ? [hotelId, roomTypeId] : [hotelId]
  );

  const applicable: any[] = [];
  for (const rule of rules.rows) {
    if (rule.start_date && dateStr < new Date(rule.start_date).toISOString().slice(0, 10)) continue;
    if (rule.end_date && dateStr > new Date(rule.end_date).toISOString().slice(0, 10)) continue;

    applicable.push({
      id: rule.id,
      name: rule.name,
      ruleType: rule.rule_type,
      adjustmentType: rule.adjustment_type,
      adjustmentValue: parseFloat(rule.adjustment_value),
      priority: rule.priority,
    });
  }

  return applicable;
}

export async function createRuleSchedule(ruleId: string, hotelId: string, data: {
  dayOfWeek?: number;
  startTime?: string;
  endTime?: string;
  channel?: string;
}) {
  const res = await db.tenantQuery(hotelId,
    `INSERT INTO pricing_rule_schedules (rule_id, hotel_id, day_of_week, time_start, time_end, channel)
     VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
    [
      ruleId, hotelId, data.dayOfWeek ?? null,
      data.startTime || null, data.endTime || null,
      data.channel || null
    ]
  );
  return res.rows[0];
}

export async function applyRulesToRate(
  hotelId: string,
  basePrice: number,
  dateStr: string,
  roomTypeId: string
): Promise<{ adjustedRate: number; appliedRules: string[] }> {
  const applicable = await evaluatePricingRules(hotelId, dateStr, roomTypeId);
  let rate = basePrice;
  const appliedRules: string[] = [];

  for (const rule of applicable) {
    switch (rule.adjustmentType) {
      case 'percentage':
        rate += rate * (rule.adjustmentValue / 100);
        appliedRules.push(`${rule.name} (${rule.adjustmentValue >= 0 ? '+' : ''}${rule.adjustmentValue}%)`);
        break;
      case 'fixed':
        rate += rule.adjustmentValue;
        appliedRules.push(`${rule.name} (${rule.adjustmentValue >= 0 ? '+' : ''}${rule.adjustmentValue})`);
        break;
      case 'dynamic':
        appliedRules.push(`${rule.name} (dynamic)`);
        break;
    }
  }

  return { adjustedRate: Math.round(rate * 100) / 100, appliedRules };
}
