import { db } from '../db/client';
import { createSecurityAlert } from './monitoring';

interface AnomalyEvent {
  hotelId: string | null;
  anomalyType: string;
  severity: 'info' | 'low' | 'medium' | 'high' | 'critical';
  source: string;
  description: string;
  metricName?: string;
  metricValue?: number;
  thresholdValue?: number;
  deviationPercentage?: number;
  ipAddress?: string;
  requestPath?: string;
  requestMethod?: string;
  metadata?: Record<string, any>;
}

export async function recordAnomaly(event: AnomalyEvent): Promise<void> {
  try {
    await db.query(
      `INSERT INTO runtime_anomalies 
       (hotel_id, anomaly_type, severity, source, description, metric_name, 
        metric_value, threshold_value, deviation_percentage, ip_address, 
        request_path, request_method, metadata)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)`,
      [
        event.hotelId,
        event.anomalyType,
        event.severity,
        event.source,
        event.description,
        event.metricName || null,
        event.metricValue || null,
        event.thresholdValue || null,
        event.deviationPercentage || null,
        event.ipAddress || null,
        event.requestPath || null,
        event.requestMethod || null,
        JSON.stringify(event.metadata || {}),
      ]
    );

    if (event.severity === 'high' || event.severity === 'critical') {
      await createSecurityAlert({
        hotelId: event.hotelId,
        alertType: event.anomalyType,
        severity: event.severity,
        title: `Runtime Anomaly: ${event.anomalyType}`,
        description: event.description,
        sourceIp: event.ipAddress,
        affectedResource: event.requestPath,
        metadata: event.metadata,
      });
    }
  } catch (err) {
    console.error('[Runtime Protection] Failed to record anomaly:', err);
  }
}

export async function checkSqlAnomaly(
  hotelId: string | null,
  queryDuration: number,
  rowCount: number
): Promise<void> {
  if (queryDuration > 5000) {
    await recordAnomaly({
      hotelId,
      anomalyType: 'slow_query',
      severity: queryDuration > 30000 ? 'critical' : 'high',
      source: 'database',
      description: `SQL query took ${queryDuration}ms and returned ${rowCount} rows`,
      metricName: 'query_duration_ms',
      metricValue: queryDuration,
      thresholdValue: 5000,
      deviationPercentage: ((queryDuration - 5000) / 5000) * 100,
    });
  }

  if (rowCount > 10000) {
    await recordAnomaly({
      hotelId,
      anomalyType: 'large_result_set',
      severity: 'medium',
      source: 'database',
      description: `Query returned ${rowCount} rows (threshold: 10000)`,
      metricName: 'row_count',
      metricValue: rowCount,
      thresholdValue: 10000,
    });
  }
}

export async function checkApiAnomaly(
  hotelId: string | null,
  path: string,
  method: string,
  statusCode: number,
  responseTime: number,
  requestSize: number,
  ipAddress: string
): Promise<void> {
  if (responseTime > 10000) {
    await recordAnomaly({
      hotelId,
      anomalyType: 'slow_api_response',
      severity: responseTime > 30000 ? 'critical' : 'medium',
      source: 'api',
      description: `${method} ${path} took ${responseTime}ms`,
      metricName: 'response_time_ms',
      metricValue: responseTime,
      thresholdValue: 10000,
      ipAddress,
      requestPath: path,
      requestMethod: method,
    });
  }

  if (requestSize > 5 * 1024 * 1024) {
    await recordAnomaly({
      hotelId,
      anomalyType: 'large_request',
      severity: 'medium',
      source: 'api',
      description: `Request to ${method} ${path} was ${(requestSize / 1024 / 1024).toFixed(1)}MB`,
      metricName: 'request_size_bytes',
      metricValue: requestSize,
      thresholdValue: 5 * 1024 * 1024,
      ipAddress,
      requestPath: path,
      requestMethod: method,
    });
  }

  const highErrorRate = statusCode >= 500;
  if (highErrorRate) {
    await recordAnomaly({
      hotelId,
      anomalyType: 'server_error',
      severity: 'high',
      source: 'api',
      description: `${method} ${path} returned ${statusCode}`,
      ipAddress,
      requestPath: path,
      requestMethod: method,
      metadata: { statusCode },
    });
  }
}

export async function checkMemoryAnomaly(
  hotelId: string | null,
  memoryUsageMb: number,
  heapTotalMb: number
): Promise<void> {
  const MEMORY_WARNING_MB = 512;
  const MEMORY_CRITICAL_MB = 1024;

  if (memoryUsageMb > MEMORY_CRITICAL_MB) {
    await recordAnomaly({
      hotelId,
      anomalyType: 'memory_critical',
      severity: 'critical',
      source: 'runtime',
      description: `Memory usage at ${memoryUsageMb.toFixed(0)}MB (heap: ${heapTotalMb.toFixed(0)}MB)`,
      metricName: 'memory_usage_mb',
      metricValue: memoryUsageMb,
      thresholdValue: MEMORY_CRITICAL_MB,
    });
  } else if (memoryUsageMb > MEMORY_WARNING_MB) {
    await recordAnomaly({
      hotelId,
      anomalyType: 'memory_high',
      severity: 'medium',
      source: 'runtime',
      description: `Memory usage at ${memoryUsageMb.toFixed(0)}MB`,
      metricName: 'memory_usage_mb',
      metricValue: memoryUsageMb,
      thresholdValue: MEMORY_WARNING_MB,
    });
  }
}

export async function checkQueueAnomaly(
  hotelId: string | null,
  queueName: string,
  queueDepth: number,
  processingTime: number
): Promise<void> {
  const DEPTH_WARNING = 100;
  const DEPTH_CRITICAL = 500;
  const TIME_WARNING_MS = 30000;

  if (queueDepth > DEPTH_CRITICAL) {
    await recordAnomaly({
      hotelId,
      anomalyType: 'queue_backlog_critical',
      severity: 'critical',
      source: 'queue',
      description: `Queue ${queueName} has ${queueDepth} pending items`,
      metricName: 'queue_depth',
      metricValue: queueDepth,
      thresholdValue: DEPTH_CRITICAL,
      metadata: { queueName, processingTime },
    });
  } else if (queueDepth > DEPTH_WARNING) {
    await recordAnomaly({
      hotelId,
      anomalyType: 'queue_backlog',
      severity: 'medium',
      source: 'queue',
      description: `Queue ${queueName} has ${queueDepth} pending items`,
      metricName: 'queue_depth',
      metricValue: queueDepth,
      thresholdValue: DEPTH_WARNING,
      metadata: { queueName, processingTime },
    });
  }

  if (processingTime > TIME_WARNING_MS) {
    await recordAnomaly({
      hotelId,
      anomalyType: 'queue_slow_processing',
      severity: 'medium',
      source: 'queue',
      description: `Queue ${queueName} item processing took ${processingTime}ms`,
      metricName: 'processing_time_ms',
      metricValue: processingTime,
      thresholdValue: TIME_WARNING_MS,
      metadata: { queueName, queueDepth },
    });
  }
}

export async function getRuntimeHealth(
  hotelId: string | null
): Promise<{ status: string; anomalies: number; criticalCount: number }> {
  try {
    const result = await db.query(
      `SELECT 
        COUNT(*) as total,
        COUNT(*) FILTER (WHERE severity IN ('high', 'critical') AND is_processed = FALSE) as critical_unprocessed
       FROM runtime_anomalies
       WHERE created_at > NOW() - INTERVAL '24 hours'
         AND ($1::UUID IS NULL OR hotel_id = $1)`,
      [hotelId || null]
    );

    const stats = result.rows[0] || { total: 0, critical_unprocessed: 0 };
    return {
      status: stats.critical_unprocessed > 0 ? 'degraded' : 'healthy',
      anomalies: parseInt(stats.total) || 0,
      criticalCount: parseInt(stats.critical_unprocessed) || 0,
    };
  } catch {
    return { status: 'unknown', anomalies: 0, criticalCount: 0 };
  }
}
