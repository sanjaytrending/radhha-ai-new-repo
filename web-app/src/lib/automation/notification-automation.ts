import { db } from '@/lib/db/client';
import { generateCorrelationId } from './utils';

export type NotificationChannel = 'email' | 'whatsapp' | 'sms' | 'push' | 'in_app' | 'webhook';
export type DeliveryStatus = 'pending' | 'sent' | 'delivered' | 'failed' | 'bounced' | 'read' | 'clicked';

export interface NotificationRule {
  id: string;
  hotel_id: string;
  name: string;
  event_type: string;
  conditions: Record<string, any>;
  channels: NotificationChannel[];
  template_id?: string;
  priority: number;
  rate_limit?: number;
  quiet_hours?: Record<string, any>;
  status: string;
  cooldown_seconds: number;
}

export async function createNotificationRule(params: {
  hotelId: string; name: string; description?: string; eventType: string;
  conditions?: Record<string, any>; channels: NotificationChannel[];
  templateId?: string; priority?: number; rateLimit?: number;
  quietHours?: Record<string, any>; cooldownSeconds?: number; createdBy?: string;
}): Promise<any> {
  const result = await db.tenantQuery<any>(
    params.hotelId,
    `INSERT INTO notification_rules (hotel_id, name, description, event_type, conditions, channels, template_id, priority, rate_limit, quiet_hours, cooldown_seconds, created_by)
     VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7, $8, $9, $10::jsonb, $11, $12) RETURNING *`,
    [
      params.hotelId, params.name, params.description || null, params.eventType,
      JSON.stringify(params.conditions || {}), params.channels,
      params.templateId || null, params.priority || 5,
      params.rateLimit || null, JSON.stringify(params.quietHours || {}),
      params.cooldownSeconds || 0, params.createdBy || null,
    ]
  );
  return result.rows[0];
}

export async function getNotificationRules(hotelId: string): Promise<NotificationRule[]> {
  const result = await db.tenantQuery<any>(hotelId, 'SELECT * FROM notification_rules ORDER BY priority DESC, created_at DESC');
  return result.rows;
}

export async function updateNotificationRule(hotelId: string, id: string, updates: any): Promise<void> {
  const sets: string[] = [];
  const params: any[] = [];
  let idx = 1;
  for (const [key, value] of Object.entries(updates)) {
    if (['id', 'hotel_id', 'created_at', 'created_by'].includes(key)) continue;
    sets.push(`${key} = $${idx++}`);
    params.push(typeof value === 'object' && value !== null ? JSON.stringify(value) : value);
  }
  params.push(id);
  await db.tenantQuery(hotelId, `UPDATE notification_rules SET ${sets.join(', ')}, updated_at = NOW() WHERE id = $${idx}`, params);
}

export async function deleteNotificationRule(hotelId: string, id: string): Promise<void> {
  await db.tenantQuery(hotelId, 'DELETE FROM notification_rules WHERE id = $1', [id]);
}

// -- Templates --

export async function createNotificationTemplate(params: {
  hotelId: string; name: string; description?: string; channel: NotificationChannel;
  subject?: string; bodyTemplate: string; variables?: string[];
  mimeType?: string; createdBy?: string;
}): Promise<any> {
  const result = await db.tenantQuery<any>(
    params.hotelId,
    `INSERT INTO notification_templates (hotel_id, name, description, channel, subject, body_template, variables, mime_type, created_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, $9) RETURNING *`,
    [
      params.hotelId, params.name, params.description || null, params.channel,
      params.subject || null, params.bodyTemplate,
      JSON.stringify(params.variables || []), params.mimeType || 'text/plain',
      params.createdBy || null,
    ]
  );
  return result.rows[0];
}

export async function getNotificationTemplates(hotelId: string, channel?: NotificationChannel): Promise<any[]> {
  if (channel) {
    const res = await db.tenantQuery<any>(hotelId, 'SELECT * FROM notification_templates WHERE hotel_id = $1 AND channel = $2 ORDER BY created_at DESC', [hotelId, channel]);
    return res.rows;
  }
  const res = await db.tenantQuery<any>(hotelId, 'SELECT * FROM notification_templates ORDER BY created_at DESC');
  return res.rows;
}

export async function renderTemplate(template: string, variables: Record<string, any>): Promise<string> {
  return template.replace(/\{\{(\w+)\}\}/g, (_, key) => String(variables[key] ?? `{{${key}}}`));
}

// -- Delivery --

export async function sendNotification(params: {
  hotelId: string; ruleId?: string; templateId?: string; channel: NotificationChannel;
  recipient: string; subject?: string; body: string;
  metadata?: Record<string, any>; correlationId?: string;
}): Promise<string> {
  const delivery = await db.tenantQuery<any>(
    params.hotelId,
    `INSERT INTO notification_delivery_log (hotel_id, rule_id, template_id, channel, recipient, subject, body, status, metadata, correlation_id)
     VALUES ($1, $2, $3, $4, $5, $6, $7, 'pending', $8::jsonb, $9) RETURNING id`,
    [
      params.hotelId, params.ruleId || null, params.templateId || null, params.channel,
      params.recipient, params.subject || null, params.body,
      JSON.stringify(params.metadata || {}),
      params.correlationId || generateCorrelationId(),
    ]
  );
  const deliveryId = delivery.rows[0].id;

  // Attempt delivery
  try {
    const result = await attemptDelivery(params.channel, params.recipient, params.subject, params.body);
    await db.tenantQuery(
      params.hotelId,
      `UPDATE notification_delivery_log SET status = $1, provider_message_id = $2, sent_at = NOW(), delivered_at = $3 WHERE id = $4`,
      [result.success ? 'sent' : 'failed', result.messageId || null, result.success ? new Date().toISOString() : null, deliveryId]
    );
  } catch (err: any) {
    await db.tenantQuery(
      params.hotelId,
      `UPDATE notification_delivery_log SET status = 'failed', error_message = $1 WHERE id = $2`,
      [err.message, deliveryId]
    );
  }

  return deliveryId;
}

async function attemptDelivery(channel: string, recipient: string, subject?: string, body?: string): Promise<{ success: boolean; messageId?: string }> {
  switch (channel) {
    case 'in_app':
      return { success: true, messageId: `inapp_${Date.now()}` };
    case 'email':
      // Would call email service
      return { success: true, messageId: `email_${Date.now()}` };
    case 'whatsapp':
      // Would call WhatsApp API
      return { success: true, messageId: `wa_${Date.now()}` };
    default:
      return { success: true };
  }
}

export async function getDeliveryLog(hotelId: string, opts?: { status?: string; channel?: string; limit?: number }): Promise<any[]> {
  const conditions = ['hotel_id = $1'];
  const params: any[] = [hotelId];
  let idx = 2;
  if (opts?.status) { conditions.push(`status = $${idx++}`); params.push(opts.status); }
  if (opts?.channel) { conditions.push(`channel = $${idx++}`); params.push(opts.channel); }
  const result = await db.tenantQuery<any>(hotelId, `SELECT * FROM notification_delivery_log WHERE ${conditions.join(' AND ')} ORDER BY created_at DESC LIMIT $${idx}`, [...params, opts?.limit || 100]);
  return result.rows;
}
