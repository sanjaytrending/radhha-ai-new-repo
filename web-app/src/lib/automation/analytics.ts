import { db } from '@/lib/db/client';

export interface AutomationAnalytics {
  workflows: {
    total: number; active: number; completed_today: number; failed_today: number;
    avg_runtime_ms: number; success_rate: number;
    by_category: Record<string, number>;
  };
  scheduler: {
    active: number; executed_today: number; missed_today: number; failed_today: number;
    by_type: Record<string, number>;
    avg_queue_wait_ms: number;
  };
  events: {
    total_1h: number; total_24h: number; failed_1h: number;
    dlq_depth: number; subscriptions: number;
    by_type: Record<string, number>;
  };
  notifications: {
    sent_24h: number; delivered_24h: number; failed_24h: number;
    open_rate: number; click_rate: number;
    by_channel: Record<string, number>;
  };
  approvals: {
    pending: number; approved_24h: number; rejected_24h: number;
    avg_resolution_hours: number; escalation_rate: number;
  };
  sla: {
    active_tracking: number; breached: number; compliance_rate: number;
    avg_response_time_min: number; avg_resolution_time_min: number;
  };
  integrations: {
    active_endpoints: number; calls_24h: number; success_rate_24h: number;
    avg_latency_ms: number; rate_limited_24h: number;
  };
  circuit_breakers: {
    open: number; closed: number; half_open: number; total_trips_24h: number;
  };
}

export async function getAutomationAnalytics(hotelId?: string): Promise<AutomationAnalytics> {
  const q = (sql: string, params?: any[]) =>
    hotelId ? db.tenantQuery(hotelId, sql, params) : db.query(sql, params);

  const today = new Date().toISOString().split('T')[0];

  const [
    wrCounts, wrToday, wrRuntime,
    schCounts, schToday,
    evCounts,
    notifCounts,
    apprCounts,
    slaCounts,
    intCounts,
    cbCounts,
  ] = await Promise.all([
    q(`SELECT COUNT(*) total, COUNT(*) FILTER (WHERE status='active') active FROM workflow_definitions`),
    q(`SELECT COUNT(*) completed_today, COUNT(*) FILTER (WHERE status='failed') failed_today FROM workflow_executions WHERE created_at::date = $1::date`, [today]),
    q(`SELECT AVG(duration_ms) avg_ms FROM workflow_executions WHERE status='completed' AND created_at > NOW() - INTERVAL '7 days'`),
    q(`SELECT COUNT(*) FILTER (WHERE status='active') active FROM scheduled_jobs`),
    q(`SELECT COUNT(*) executed_today, COUNT(*) FILTER (WHERE status='failed') failed_today FROM scheduled_job_executions WHERE created_at::date = $1::date`, [today]),
    q(`SELECT COUNT(*) FILTER (WHERE created_at > NOW() - INTERVAL '1 hour') total_1h, COUNT(*) FILTER (WHERE created_at > NOW() - INTERVAL '24 hours') total_24h, COUNT(*) FILTER (WHERE created_at > NOW() - INTERVAL '1 hour' AND status='failed') failed_1h, (SELECT COUNT(*) FROM event_bus_dlq WHERE status='pending') dlq_depth, (SELECT COUNT(*) FROM event_bus_subscriptions WHERE status='active') subscriptions FROM event_bus_events`),
    q(`SELECT COUNT(*) FILTER (WHERE created_at > NOW() - INTERVAL '24 hours') sent_24h, COUNT(*) FILTER (WHERE created_at > NOW() - INTERVAL '24 hours' AND status IN ('delivered','read','clicked')) delivered_24h, COUNT(*) FILTER (WHERE created_at > NOW() - INTERVAL '24 hours' AND status='failed') failed_24h FROM notification_delivery_log`),
    q(`SELECT COUNT(*) FILTER (WHERE status='pending') pending, COUNT(*) FILTER (WHERE completed_at > NOW() - INTERVAL '24 hours' AND status='approved') approved_24h, COUNT(*) FILTER (WHERE completed_at > NOW() - INTERVAL '24 hours' AND status='rejected') rejected_24h FROM approval_requests`),
    q(`SELECT COUNT(*) FILTER (WHERE status='active') active_tracking, COUNT(*) FILTER (WHERE status='breached') breached FROM sla_tracking`),
    q(`SELECT COUNT(*) FILTER (WHERE status='active') active_endpoints FROM integration_endpoints`),
    q(`SELECT COUNT(*) FILTER (WHERE state='open') open, COUNT(*) FILTER (WHERE state='closed') closed, COUNT(*) FILTER (WHERE state='half_open') half_open FROM circuit_breaker_states`),
  ]);

  const row = (r: any) => r?.[0] || {};

  // Event type breakdown
  const eventTypes = await q('SELECT event_type, COUNT(*) cnt FROM event_bus_events WHERE created_at > NOW() - INTERVAL \'24 hours\' GROUP BY event_type ORDER BY cnt DESC LIMIT 20');

  return {
    workflows: {
      total: Number(row(wrCounts).total) || 0,
      active: Number(row(wrCounts).active) || 0,
      completed_today: Number(row(wrToday).completed_today) || 0,
      failed_today: Number(row(wrToday).failed_today) || 0,
      avg_runtime_ms: Math.round(Number(row(wrRuntime).avg_ms) || 0),
      success_rate: calculateRate(Number(row(wrToday).completed_today), Number(row(wrToday).failed_today)),
      by_category: {},
    },
    scheduler: {
      active: Number(row(schCounts).active) || 0,
      executed_today: Number(row(schToday).executed_today) || 0,
      missed_today: 0,
      failed_today: Number(row(schToday).failed_today) || 0,
      by_type: {},
      avg_queue_wait_ms: 0,
    },
    events: {
      total_1h: Number(row(evCounts).total_1h) || 0,
      total_24h: Number(row(evCounts).total_24h) || 0,
      failed_1h: Number(row(evCounts).failed_1h) || 0,
      dlq_depth: Number(row(evCounts).dlq_depth) || 0,
      subscriptions: Number(row(evCounts).subscriptions) || 0,
      by_type: Object.fromEntries((eventTypes.rows || []).map((e: any) => [e.event_type, Number(e.cnt)])),
    },
    notifications: {
      sent_24h: Number(row(notifCounts).sent_24h) || 0,
      delivered_24h: Number(row(notifCounts).delivered_24h) || 0,
      failed_24h: Number(row(notifCounts).failed_24h) || 0,
      open_rate: calculateRate(Number(row(notifCounts).delivered_24h), Number(row(notifCounts).sent_24h)),
      click_rate: 0,
      by_channel: {},
    },
    approvals: {
      pending: Number(row(apprCounts).pending) || 0,
      approved_24h: Number(row(apprCounts).approved_24h) || 0,
      rejected_24h: Number(row(apprCounts).rejected_24h) || 0,
      avg_resolution_hours: 0,
      escalation_rate: 0,
    },
    sla: {
      active_tracking: Number(row(slaCounts).active_tracking) || 0,
      breached: Number(row(slaCounts).breached) || 0,
      compliance_rate: 0,
      avg_response_time_min: 0,
      avg_resolution_time_min: 0,
    },
    integrations: {
      active_endpoints: Number(row(intCounts).active_endpoints) || 0,
      calls_24h: 0,
      success_rate_24h: 0,
      avg_latency_ms: 0,
      rate_limited_24h: 0,
    },
    circuit_breakers: {
      open: Number(row(cbCounts).open) || 0,
      closed: Number(row(cbCounts).closed) || 0,
      half_open: Number(row(cbCounts).half_open) || 0,
      total_trips_24h: 0,
    },
  };
}

function calculateRate(numerator: number, denominator: number): number {
  if (denominator === 0 && numerator === 0) return 100;
  if (denominator === 0) return 0;
  const total = numerator + denominator;
  return total === 0 ? 100 : Math.round((numerator / total) * 100);
}
