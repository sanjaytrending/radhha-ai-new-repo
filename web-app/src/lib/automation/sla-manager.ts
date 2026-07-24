import { db } from '@/lib/db/client';
import { createNotification } from '@/lib/notifications';

export type SLAPriority = 'critical' | 'high' | 'normal' | 'low';
export type SLATrackingStatus = 'active' | 'breached' | 'resolved' | 'closed';
export type BreachType = 'response' | 'resolution' | 'both';

export async function createSLAPolicy(params: {
  hotelId: string; name: string; description?: string;
  entityType: string; priority?: SLAPriority;
  responseTimeMinutes: number; resolutionTimeMinutes: number;
  escalationRule?: Record<string, any>;
  businessHoursOnly?: boolean; businessHours?: Record<string, any>;
  notificationChannels?: string[]; createdBy?: string;
}): Promise<any> {
  const result = await db.tenantQuery<any>(
    params.hotelId,
    `INSERT INTO sla_policies (hotel_id, name, description, entity_type, priority, response_time_minutes, resolution_time_minutes, escalation_rule, business_hours_only, business_hours, notification_channels, created_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9, $10::jsonb, $11, $12) RETURNING *`,
    [
      params.hotelId, params.name, params.description || null,
      params.entityType, params.priority || 'normal',
      params.responseTimeMinutes, params.resolutionTimeMinutes,
      JSON.stringify(params.escalationRule || {}),
      params.businessHoursOnly || false,
      JSON.stringify(params.businessHours || {}),
      params.notificationChannels || ['in_app', 'email'],
      params.createdBy || null,
    ]
  );
  return result.rows[0];
}

export async function getSLAPolicies(hotelId: string): Promise<any[]> {
  const result = await db.tenantQuery<any>(hotelId, 'SELECT * FROM sla_policies ORDER BY created_at DESC');
  return result.rows;
}

export async function updateSLAPolicy(hotelId: string, id: string, updates: any): Promise<void> {
  const sets: string[] = [];
  const params: any[] = [];
  let idx = 1;
  for (const [key, value] of Object.entries(updates)) {
    if (['id', 'hotel_id', 'created_at', 'created_by'].includes(key)) continue;
    sets.push(`${key} = $${idx++}`);
    params.push(typeof value === 'object' && value !== null ? JSON.stringify(value) : value);
  }
  params.push(id);
  await db.tenantQuery(hotelId, `UPDATE sla_policies SET ${sets.join(', ')}, updated_at = NOW() WHERE id = $${idx}`, params);
}

// -- Tracking --

export async function startSLATracking(params: {
  hotelId: string; slaPolicyId: string; entityType: string; entityId: string;
}): Promise<string> {
  const policyRes = await db.tenantQuery<any>(params.hotelId, 'SELECT * FROM sla_policies WHERE id = $1', [params.slaPolicyId]);
  const policy = policyRes.rows[0];
  if (!policy) throw new Error('SLA policy not found');

  const now = new Date();
  const responseDeadline = calculateDeadline(now, policy.response_time_minutes, policy);
  const resolutionDeadline = calculateDeadline(now, policy.resolution_time_minutes, policy);

  const result = await db.tenantQuery<any>(
    params.hotelId,
    `INSERT INTO sla_tracking (sla_policy_id, hotel_id, entity_type, entity_id, response_deadline, resolution_deadline)
     VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
    [params.slaPolicyId, params.hotelId, params.entityType, params.entityId, responseDeadline.toISOString(), resolutionDeadline.toISOString()]
  );
  return result.rows[0].id;
}

/**
 * Returns the hotel's default SLA policy, creating a "Standard Guest Response"
 * policy on first use if none exists. Keeps SLA wiring zero-config per hotel.
 */
export async function ensureDefaultSLAPolicy(hotelId: string): Promise<{ id: string }> {
  const existing = await db.tenantQuery<any>(
    hotelId,
    `SELECT id FROM sla_policies WHERE hotel_id = $1 ORDER BY created_at ASC LIMIT 1`,
    [hotelId]
  );
  if (existing.rowCount && existing.rowCount > 0) {
    return existing.rows[0];
  }
  return createSLAPolicy({
    hotelId,
    name: 'Standard Guest Response',
    description: 'Default SLA applied to every new guest conversation.',
    entityType: 'conversation',
    priority: 'normal',
    responseTimeMinutes: 15,
    resolutionTimeMinutes: 240,
    notificationChannels: ['in_app'],
  });
}

/**
 * Starts SLA tracking for a freshly created conversation using the hotel's
 * default policy. Callers should catch and log failures — SLA tracking must
 * never block message delivery or conversation creation.
 */
export async function ensureConversationSLA(hotelId: string, conversationId: string): Promise<void> {
  const policy = await ensureDefaultSLAPolicy(hotelId);
  await startSLATracking({
    hotelId,
    slaPolicyId: policy.id,
    entityType: 'conversation',
    entityId: conversationId,
  });
}

export async function markFirstResponse(hotelId: string, trackingId: string): Promise<void> {
  const trackRes = await db.tenantQuery<any>(hotelId, 'SELECT * FROM sla_tracking WHERE id = $1', [trackingId]);
  const track = trackRes.rows[0];
  if (!track || track.first_response_at) return;

  const breached = new Date() > new Date(track.response_deadline);
  await db.tenantQuery(
    hotelId,
    `UPDATE sla_tracking SET first_response_at = NOW(), response_breached = $1 WHERE id = $2`,
    [breached, trackingId]
  );

  if (breached) await recordBreach(hotelId, trackingId, track.sla_policy_id, 'response');
}

export async function resolveSLATracking(hotelId: string, trackingId: string): Promise<void> {
  const trackRes = await db.tenantQuery<any>(hotelId, 'SELECT * FROM sla_tracking WHERE id = $1', [trackingId]);
  const track = trackRes.rows[0];
  if (!track) return;

  const resolutionBreached = new Date() > new Date(track.resolution_deadline);
  await db.tenantQuery(
    hotelId,
    `UPDATE sla_tracking SET resolved_at = NOW(), status = 'resolved', resolution_breached = $1 WHERE id = $2`,
    [resolutionBreached, trackingId]
  );

  if (resolutionBreached) await recordBreach(hotelId, trackingId, track.sla_policy_id, 'resolution');
}

async function recordBreach(hotelId: string, trackingId: string, policyId: string, breachType: string): Promise<void> {
  await db.tenantQuery(
    hotelId,
    `UPDATE sla_tracking SET status = 'breached', breach_count = breach_count + 1 WHERE id = $1`,
    [trackingId]
  );

  const breach = await db.tenantQuery<any>(
    hotelId,
    `INSERT INTO sla_breaches (sla_tracking_id, sla_policy_id, hotel_id, breach_type) VALUES ($1, $2, $3, $4) RETURNING id`,
    [trackingId, policyId, hotelId, breachType]
  );

  await createNotification({
    hotelId,
    type: 'system_alert',
    message: `SLA breach: ${breachType} deadline missed for tracking ${trackingId}`,
    entityType: 'sla_breach',
    entityId: breach.rows[0].id,
  });
}

export async function getSLATracking(hotelId: string, opts?: { status?: string; entityType?: string; limit?: number }): Promise<any[]> {
  const conditions = ['t.hotel_id = $1'];
  const params: any[] = [hotelId];
  let idx = 2;
  if (opts?.status) { conditions.push(`t.status = $${idx++}`); params.push(opts.status); }
  if (opts?.entityType) { conditions.push(`t.entity_type = $${idx++}`); params.push(opts.entityType); }
  const result = await db.tenantQuery<any>(
    hotelId,
    `SELECT t.*, p.name AS policy_name, p.priority FROM sla_tracking t
     JOIN sla_policies p ON p.id = t.sla_policy_id
     WHERE ${conditions.join(' AND ')} ORDER BY t.created_at DESC LIMIT $${idx}`,
    [...params, opts?.limit || 50]
  );
  return result.rows;
}

export async function getSLABreaches(hotelId: string, limit = 50): Promise<any[]> {
  const result = await db.tenantQuery<any>(
    hotelId,
    `SELECT b.*, p.name AS policy_name, p.priority FROM sla_breaches b
     JOIN sla_policies p ON p.id = b.sla_policy_id
     WHERE b.hotel_id = $1 ORDER BY b.created_at DESC LIMIT $2`,
    [hotelId, limit]
  );
  return result.rows;
}

function calculateDeadline(from: Date, minutes: number, policy: any): Date {
  if (policy.business_hours_only && policy.business_hours?.start) {
    return calculateBusinessHoursDeadline(from, minutes, policy.business_hours);
  }
  return new Date(from.getTime() + minutes * 60000);
}

function calculateBusinessHoursDeadline(from: Date, minutes: number, hours: any): Date {
  const start = hours.start || '09:00';
  const end = hours.end || '18:00';
  const [startH, startM] = start.split(':').map(Number);
  const [endH, endM] = end.split(':').map(Number);
  const workDayMs = (endH * 60 + endM - startH * 60 - startM) * 60000;

  let remaining = minutes * 60000;
  let current = new Date(from);

  while (remaining > 0) {
    const dayStart = new Date(current);
    dayStart.setHours(startH, startM, 0, 0);
    const dayEnd = new Date(current);
    dayEnd.setHours(endH, endM, 0, 0);

    if (current < dayStart) current = dayStart;
    if (current > dayEnd) {
      current.setDate(current.getDate() + 1);
      current.setHours(startH, startM, 0, 0);
      continue;
    }

    const available = dayEnd.getTime() - current.getTime();
    if (available >= remaining) {
      return new Date(current.getTime() + remaining);
    }
    remaining -= available;
    current.setDate(current.getDate() + 1);
    current.setHours(startH, startM, 0, 0);
  }

  return current;
}
