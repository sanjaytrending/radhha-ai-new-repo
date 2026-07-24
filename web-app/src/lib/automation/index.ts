import { db } from '@/lib/db/client';
import { getSessionHotelId } from './utils';

export * from './workflow-engine';
export * from './scheduler';
export * from './event-bus';
export * from './notification-automation';
export * from './approval-engine';
export * from './sla-manager';
export * from './integration-center';
export * from './circuit-breaker';
export * from './analytics';
export * from './proactive-triggers';
export * from './scheduled-jobs-worker';

export type AutomationModule =
  | 'workflows'
  | 'scheduler'
  | 'event_bus'
  | 'notifications'
  | 'approvals'
  | 'sla'
  | 'integrations'
  | 'circuit_breaker';

export interface AutomationStats {
  workflows: { total: number; active: number; failed: number };
  scheduler: { active: number; pending: number; missed: number };
  event_bus: { subscriptions: number; throughput_1h: number; dlq_depth: number };
  notifications: { rules: number; sent_24h: number; failed_24h: number };
  approvals: { pending: number; avg_time_hours: number };
  sla: { active: number; breached: number };
  integrations: { active: number; failed_24h: number };
  circuit_breaker: { open: number };
  workers: { active: number; queue_depth: number };
}

export async function getMissedJobs(hotelId?: string): Promise<any[]> {
  const hid = hotelId || (await getSessionHotelId());
  if (!hid) return [];
  const result = await db.tenantQuery(hid, `SELECT * FROM scheduled_job_executions WHERE status = 'missed' ORDER BY created_at DESC LIMIT 50`);
  return result.rows;
}

export async function recoverMissedJobs(hotelId?: string): Promise<number> {
  const hid = hotelId || (await getSessionHotelId());
  if (!hid) return 0;
  const result = await db.tenantQuery(hid, `UPDATE scheduled_jobs SET status = 'active', next_run_at = NOW() WHERE status = 'failed' AND job_type IN ('cron', 'recurring') RETURNING id`);
  return result.rowCount || 0;
}

export async function getAutomationStats(hotelId?: string): Promise<AutomationStats> {
  const hid = hotelId || (await getSessionHotelId());
  const q = (sql: string, params?: any[]) =>
    hid ? db.tenantQuery(hid, sql, params) : db.query(sql, params);

  const [
    workflows,
    scheduler,
    eventBus,
    notifications,
    approvals,
    sla,
    integrations,
    circuitBreaker,
  ] = await Promise.all([
    q(`SELECT COUNT(*) total, COUNT(*) FILTER (WHERE status='active') active, COUNT(*) FILTER (WHERE status='failed') failed FROM workflow_definitions`),
    q(`SELECT COUNT(*) FILTER (WHERE status='active') active, COUNT(*) FILTER (WHERE status='pending') pending FROM scheduled_jobs`),
    q(`SELECT (SELECT COUNT(*) FROM event_bus_subscriptions WHERE status='active') subscriptions, (SELECT COUNT(*) FROM event_bus_events WHERE created_at > NOW() - INTERVAL '1 hour') throughput_1h, (SELECT COUNT(*) FROM event_bus_dlq WHERE status='pending') dlq_depth`),
    q(`SELECT (SELECT COUNT(*) FROM notification_rules WHERE status='active') rules, (SELECT COUNT(*) FROM notification_delivery_log WHERE created_at > NOW() - INTERVAL '24 hours') sent_24h, (SELECT COUNT(*) FROM notification_delivery_log WHERE created_at > NOW() - INTERVAL '24 hours' AND status='failed') failed_24h`),
    q(`SELECT COUNT(*) FILTER (WHERE status='pending') pending FROM approval_requests`),
    q(`SELECT COUNT(*) FILTER (WHERE status='active') active, COUNT(*) FILTER (WHERE status='breached') breached FROM sla_tracking`),
    q(`SELECT COUNT(*) FILTER (WHERE status='active') active FROM integration_endpoints`),
    q(`SELECT COUNT(*) FILTER (WHERE state='open') open FROM circuit_breaker_states`),
  ]);

  const row = (r: any) => r?.rows?.[0] || {};

  return {
    workflows: { total: Number(row(workflows).total) || 0, active: Number(row(workflows).active) || 0, failed: Number(row(workflows).failed) || 0 },
    scheduler: { active: Number(row(scheduler).active) || 0, pending: Number(row(scheduler).pending) || 0, missed: 0 },
    event_bus: { subscriptions: Number(row(eventBus).subscriptions) || 0, throughput_1h: Number(row(eventBus).throughput_1h) || 0, dlq_depth: Number(row(eventBus).dlq_depth) || 0 },
    notifications: { rules: Number(row(notifications).rules) || 0, sent_24h: Number(row(notifications).sent_24h) || 0, failed_24h: Number(row(notifications).failed_24h) || 0 },
    approvals: { pending: Number(row(approvals).pending) || 0, avg_time_hours: 0 },
    sla: { active: Number(row(sla).active) || 0, breached: Number(row(sla).breached) || 0 },
    integrations: { active: Number(row(integrations).active) || 0, failed_24h: 0 },
    circuit_breaker: { open: Number(row(circuitBreaker).open) || 0 },
    workers: { active: 0, queue_depth: 0 },
  };
}
