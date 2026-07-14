import { db } from '../db/client';
import { logger } from '../logger';

export class MonitoringService {
  static async recordMetric(data: {
    hotel_id?: string;
    agency_id?: string;
    region_code?: string;
    metric_name: string;
    metric_group: string;
    metric_value: number;
    unit?: string;
    tags?: Record<string, any>;
  }) {
    await db.query(
      `INSERT INTO monitor_metrics (hotel_id, agency_id, region_code, metric_name, metric_group, metric_value, unit, tags)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [
        data.hotel_id || null, data.agency_id || null, data.region_code || null,
        data.metric_name, data.metric_group, data.metric_value, data.unit || null,
        JSON.stringify(data.tags || {}),
      ]
    );
  }

  static async recordMetricsBatch(metrics: Array<{
    hotel_id?: string;
    agency_id?: string;
    region_code?: string;
    metric_name: string;
    metric_group: string;
    metric_value: number;
    unit?: string;
    tags?: Record<string, any>;
  }>) {
    for (const metric of metrics) {
      await this.recordMetric(metric);
    }
    return { count: metrics.length };
  }

  static async getMetrics(data: {
    hotel_id?: string;
    agency_id?: string;
    metric_name?: string;
    metric_group?: string;
    period?: { start: string; end: string };
    limit?: number;
  }) {
    let query = 'SELECT * FROM monitor_metrics WHERE 1=1';
    const params: any[] = [];

    if (data.hotel_id) { params.push(data.hotel_id); query += ` AND hotel_id = $${params.length}`; }
    if (data.agency_id) { params.push(data.agency_id); query += ` AND agency_id = $${params.length}`; }
    if (data.metric_name) { params.push(data.metric_name); query += ` AND metric_name = $${params.length}`; }
    if (data.metric_group) { params.push(data.metric_group); query += ` AND metric_group = $${params.length}`; }
    if (data.period?.start) { params.push(data.period.start); query += ` AND recorded_at >= $${params.length}`; }
    if (data.period?.end) { params.push(data.period.end); query += ` AND recorded_at <= $${params.length}`; }

    query += ' ORDER BY recorded_at DESC';
    if (data.limit) query += ` LIMIT ${data.limit}`;

    const res = await db.query(query, params);
    return res.rows;
  }

  static async getMetricAggregation(data: {
    hotel_id?: string;
    metric_name: string;
    period: { start: string; end: string };
    aggregation?: string;
  }) {
    const agg = data.aggregation || 'avg';
    const query = `
      SELECT
        DATE_TRUNC('hour', recorded_at) as time_bucket,
        ${agg}(metric_value) as value
      FROM monitor_metrics
      WHERE metric_name = $1
        AND recorded_at >= $2
        AND recorded_at <= $3
        ${data.hotel_id ? 'AND hotel_id = $4' : ''}
      GROUP BY time_bucket
      ORDER BY time_bucket
    `;
    const params: any[] = [data.metric_name, data.period.start, data.period.end];
    if (data.hotel_id) params.push(data.hotel_id);

    const res = await db.query(query, params);
    return res.rows;
  }

  static async getDashboardSummary(hotelId?: string, agencyId?: string) {
    const periodStart = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

    let query = `
      SELECT metric_group,
        COUNT(*) as data_points,
        AVG(metric_value) as avg_value,
        MAX(metric_value) as max_value,
        MIN(metric_value) as min_value
      FROM monitor_metrics
      WHERE recorded_at >= $1`;
    const params: any[] = [periodStart];

    if (hotelId) { params.push(hotelId); query += ` AND hotel_id = $${params.length}`; }
    if (agencyId) { params.push(agencyId); query += ` AND agency_id = $${params.length}`; }

    query += ' GROUP BY metric_group ORDER BY metric_group';

    const [metricsRes, alertsRes, incidentsRes] = await Promise.all([
      db.query(query, params),
      db.query(
        `SELECT severity, COUNT(*) as count FROM monitor_alerts
         WHERE status = 'firing' ${hotelId ? 'AND hotel_id = $1' : ''} ${agencyId ? 'AND agency_id = $1' : ''}
         GROUP BY severity`,
        [hotelId || agencyId || '']
      ),
      db.query(
        `SELECT severity, COUNT(*) as count FROM incidents
         WHERE status NOT IN ('resolved', 'postmortem') ${hotelId ? 'AND hotel_id = $1' : ''} ${agencyId ? 'AND agency_id = $1' : ''}
         GROUP BY severity`,
        [hotelId || agencyId || '']
      ),
    ]);

    return {
      metrics: metricsRes.rows,
      active_alerts: alertsRes.rows,
      active_incidents: incidentsRes.rows,
    };
  }

  static async createAlert(data: {
    hotel_id?: string;
    agency_id?: string;
    region_code?: string;
    alert_name: string;
    alert_type: string;
    severity: string;
    metric_name?: string;
    metric_value?: number;
    threshold_value?: number;
    message?: string;
    metadata?: Record<string, any>;
  }) {
    const res = await db.query(
      `INSERT INTO monitor_alerts (hotel_id, agency_id, region_code, alert_name, alert_type, severity, metric_name, metric_value, threshold_value, message, metadata)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
       RETURNING *`,
      [
        data.hotel_id || null, data.agency_id || null, data.region_code || null,
        data.alert_name, data.alert_type, data.severity,
        data.metric_name || null, data.metric_value || null, data.threshold_value || null,
        data.message || null, JSON.stringify(data.metadata || {}),
      ]
    );

    if (data.severity === 'critical' || data.severity === 'emergency') {
      logger.warn({ alert: res.rows[0] }, 'Critical alert triggered');
    }

    return res.rows[0];
  }

  static async acknowledgeAlert(alertId: string, userId: string) {
    await db.query(
      `UPDATE monitor_alerts SET status = 'acknowledged', acknowledged_by = $1, acknowledged_at = CURRENT_TIMESTAMP WHERE id = $2`,
      [userId, alertId]
    );
  }

  static async resolveAlert(alertId: string) {
    await db.query(
      `UPDATE monitor_alerts SET status = 'resolved', resolved_at = CURRENT_TIMESTAMP WHERE id = $1`,
      [alertId]
    );
  }

  static async getAlerts(data: {
    hotel_id?: string;
    agency_id?: string;
    status?: string;
    severity?: string;
    limit?: number;
  }) {
    let query = 'SELECT * FROM monitor_alerts WHERE 1=1';
    const params: any[] = [];

    if (data.hotel_id) { params.push(data.hotel_id); query += ` AND hotel_id = $${params.length}`; }
    if (data.agency_id) { params.push(data.agency_id); query += ` AND agency_id = $${params.length}`; }
    if (data.status) { params.push(data.status); query += ` AND status = $${params.length}`; }
    if (data.severity) { params.push(data.severity); query += ` AND severity = $${params.length}`; }

    query += ' ORDER BY created_at DESC';
    if (data.limit) query += ` LIMIT ${data.limit}`;

    const res = await db.query(query, params);
    return res.rows;
  }

  static async createIncident(data: {
    hotel_id?: string;
    agency_id?: string;
    region_code?: string;
    title: string;
    description?: string;
    severity: string;
    component?: string;
    metadata?: Record<string, any>;
  }) {
    const res = await db.query(
      `INSERT INTO incidents (hotel_id, agency_id, region_code, title, description, severity, component, metadata)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING *`,
      [
        data.hotel_id || null, data.agency_id || null, data.region_code || null,
        data.title, data.description || null, data.severity,
        data.component || null, JSON.stringify(data.metadata || {}),
      ]
    );

    await db.query(
      `INSERT INTO incident_timeline (incident_id, event_type, message)
       VALUES ($1, 'created', $2)`,
      [res.rows[0].id, `Incident "${data.title}" created with ${data.severity} severity`]
    );

    return res.rows[0];
  }

  static async updateIncidentStatus(incidentId: string, status: string, message?: string) {
    await db.query(
      `UPDATE incidents SET status = $1, updated_at = CURRENT_TIMESTAMP
       ${status === 'resolved' ? ', resolved_at = CURRENT_TIMESTAMP' : ''}
       WHERE id = $2`,
      [status, incidentId]
    );

    await db.query(
      `INSERT INTO incident_timeline (incident_id, event_type, message)
       VALUES ($1, 'status_change', $2)`,
      [incidentId, message || `Status changed to ${status}`]
    );
  }

  static async getIncidents(data: {
    hotel_id?: string;
    agency_id?: string;
    status?: string;
    severity?: string;
    limit?: number;
  }) {
    let query = 'SELECT * FROM incidents WHERE 1=1';
    const params: any[] = [];

    if (data.hotel_id) { params.push(data.hotel_id); query += ` AND hotel_id = $${params.length}`; }
    if (data.agency_id) { params.push(data.agency_id); query += ` AND agency_id = $${params.length}`; }
    if (data.status) { params.push(data.status); query += ` AND status = $${params.length}`; }
    if (data.severity) { params.push(data.severity); query += ` AND severity = $${params.length}`; }

    query += ' ORDER BY detected_at DESC';
    if (data.limit) query += ` LIMIT ${data.limit}`;

    const res = await db.query(query, params);
    return res.rows;
  }

  static async getIncidentTimeline(incidentId: string) {
    const res = await db.query(
      'SELECT * FROM incident_timeline WHERE incident_id = $1 ORDER BY created_at',
      [incidentId]
    );
    return res.rows;
  }

  static async checkThresholds(hotelId?: string) {
    const rules: Array<{ metric: string; warning: number; critical: number }> = [
      { metric: 'ai_response_time_ms', warning: 3000, critical: 10000 },
      { metric: 'api_response_time_ms', warning: 1000, critical: 5000 },
      { metric: 'queue_latency_ms', warning: 5000, critical: 30000 },
      { metric: 'db_query_time_ms', warning: 500, critical: 2000 },
      { metric: 'error_rate', warning: 0.05, critical: 0.10 },
      { metric: 'cpu_usage', warning: 70, critical: 90 },
      { metric: 'memory_usage', warning: 80, critical: 95 },
    ];

    const alerts: any[] = [];

    for (const rule of rules) {
      const query = `
        SELECT AVG(metric_value) as avg_val
        FROM monitor_metrics
        WHERE metric_name = $1
          AND recorded_at > CURRENT_TIMESTAMP - INTERVAL '5 minutes'
          ${hotelId ? 'AND hotel_id = $2' : ''}
      `;
      const params: any[] = [rule.metric];
      if (hotelId) params.push(hotelId);

      const res = await db.query(query, params);
      if (res.rows.length > 0 && res.rows[0].avg_val !== null) {
        const avgVal = parseFloat(res.rows[0].avg_val);
        if (avgVal > rule.critical) {
          const alert = await this.createAlert({
            hotel_id: hotelId,
            alert_name: `${rule.metric}_critical`,
            alert_type: 'threshold',
            severity: 'critical',
            metric_name: rule.metric,
            metric_value: avgVal,
            threshold_value: rule.critical,
            message: `${rule.metric} critical threshold breached: ${avgVal} > ${rule.critical}`,
          });
          alerts.push(alert);
        } else if (avgVal > rule.warning) {
          const alert = await this.createAlert({
            hotel_id: hotelId,
            alert_name: `${rule.metric}_warning`,
            alert_type: 'threshold',
            severity: 'warning',
            metric_name: rule.metric,
            metric_value: avgVal,
            threshold_value: rule.warning,
            message: `${rule.metric} warning threshold breached: ${avgVal} > ${rule.warning}`,
          });
          alerts.push(alert);
        }
      }
    }

    return { alerts_created: alerts.length };
  }
}
