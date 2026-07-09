import { db } from '@/lib/db/client';
import { logger } from '@/lib/logger';
import {
  measureQueryLatency,
  getQueueLatency,
  getWebhookLatency,
  getAiLatency,
  getMessageLatency,
  getDbLatency,
  getWorkerUtilization,
  type QueryLatencyResult,
} from './index';

export interface ConcurrentRequestResult {
  totalRequests: number;
  successfulRequests: number;
  failedRequests: number;
  totalDurationMs: number;
  avgResponseMs: number;
  minResponseMs: number;
  maxResponseMs: number;
  p95ResponseMs: number;
  p99ResponseMs: number;
}

export interface DbBenchmarkResult {
  queries: QueryLatencyResult[];
  totalDurationMs: number;
}

export interface PerformanceReport {
  generatedAt: string;
  database: {
    poolStats: ReturnType<typeof getDbLatency>;
    workerUtilization: Awaited<ReturnType<typeof getWorkerUtilization>>;
    queueLatency: Awaited<ReturnType<typeof getQueueLatency>>;
  };
  webhook: Awaited<ReturnType<typeof getWebhookLatency>>;
  hotel: Record<string, {
    aiLatencyMs: number;
    messageLatency: Awaited<ReturnType<typeof getMessageLatency>>;
  }>;
}

export async function runConcurrentRequests(
  url: string,
  concurrentUsers: number,
  requestsPerUser: number
): Promise<ConcurrentRequestResult> {
  const totalRequests = concurrentUsers * requestsPerUser;
  const responseTimes: number[] = [];
  let successfulRequests = 0;
  let failedRequests = 0;

  const start = Date.now();

  async function simulateUser(): Promise<void> {
    for (let i = 0; i < requestsPerUser; i++) {
      const reqStart = performance.now();
      try {
        const response = await fetch(url);
        if (response.ok) {
          successfulRequests++;
        } else {
          failedRequests++;
        }
      } catch {
        failedRequests++;
      }
      responseTimes.push(performance.now() - reqStart);
    }
  }

  const workers = Array.from({ length: concurrentUsers }, () => simulateUser());
  await Promise.all(workers);

  const totalDurationMs = Date.now() - start;
  responseTimes.sort((a, b) => a - b);

  const avgResponseMs =
    responseTimes.length > 0
      ? responseTimes.reduce((a, b) => a + b, 0) / responseTimes.length
      : 0;

  return {
    totalRequests,
    successfulRequests,
    failedRequests,
    totalDurationMs,
    avgResponseMs,
    minResponseMs: responseTimes[0] || 0,
    maxResponseMs: responseTimes[responseTimes.length - 1] || 0,
    p95ResponseMs: responseTimes[Math.floor(responseTimes.length * 0.95)] || 0,
    p99ResponseMs: responseTimes[Math.floor(responseTimes.length * 0.99)] || 0,
  };
}

export async function runDbBenchmark(hotelId: string): Promise<DbBenchmarkResult> {
  const criticalQueries = [
    {
      label: 'Active bookings for date range',
      sql: `SELECT b.id, b.check_in, b.check_out, b.total_amount, g.name as guest_name
FROM bookings b
JOIN guests g ON b.guest_id = g.id
WHERE b.hotel_id = $1
  AND b.status NOT IN ('cancelled', 'pending')
  AND b.check_in >= CURRENT_DATE
  AND b.check_in < CURRENT_DATE + INTERVAL '30 days'
ORDER BY b.check_in`,
    },
    {
      label: 'Conversation list with last message',
      sql: `SELECT c.id, c.status, c.responder_mode, g.name as guest_name,
  (SELECT message FROM messages WHERE conversation_id = c.id ORDER BY timestamp DESC LIMIT 1) as last_message
FROM conversations c
JOIN guests g ON c.guest_id = g.id
WHERE c.hotel_id = $1
ORDER BY c.updated_at DESC
LIMIT 50`,
    },
    {
      label: 'AI token usage summary',
      sql: `SELECT provider, model_name,
  COUNT(*)::integer as call_count,
  SUM(prompt_tokens + completion_tokens) as total_tokens,
  SUM(cost) as total_cost,
  AVG(response_time_ms)::integer as avg_response_ms
FROM ai_token_logs
WHERE hotel_id = $1
  AND created_at >= CURRENT_TIMESTAMP - INTERVAL '7 days'
GROUP BY provider, model_name
ORDER BY total_cost DESC`,
    },
    {
      label: 'Room availability check',
      sql: `SELECT rt.id, rt.name, rt.base_price, rt.capacity,
  COUNT(r.id) as total_rooms,
  COUNT(r.id) FILTER (
    WHERE r.status = 'available'
      AND r.id NOT IN (
        SELECT room_id FROM bookings
        WHERE hotel_id = $1
          AND status NOT IN ('cancelled', 'pending')
          AND check_in < CURRENT_DATE + INTERVAL '3 days'
          AND check_out > CURRENT_DATE
      )
  ) as available_rooms
FROM room_types rt
LEFT JOIN rooms r ON r.room_type_id = rt.id AND r.hotel_id = $1
WHERE rt.hotel_id = $1
GROUP BY rt.id, rt.name, rt.base_price, rt.capacity
ORDER BY rt.name`,
    },
    {
      label: 'Queue priority distribution',
      sql: `SELECT priority, status, COUNT(*)::integer as count
FROM retry_queue
WHERE (hotel_id = $1 OR hotel_id IS NULL)
GROUP BY priority, status
ORDER BY priority`,
    },
  ];

  const queryStart = Date.now();
  const results: DbBenchmarkResult['queries'] = [];

  for (const q of criticalQueries) {
    try {
      const result = await measureQueryLatency(hotelId, q.sql, [hotelId], q.label);
      results.push(result);
    } catch (error) {
      logger.error({ label: q.label, error }, `[DB Benchmark] Query failed: ${q.label}`);
      results.push({
        label: q.label,
        durationMs: 0,
        query: q.sql.substring(0, 300),
        rows: 0,
        plan: [],
      });
    }
  }

  return {
    queries: results,
    totalDurationMs: Date.now() - queryStart,
  };
}

export async function getPerformanceReport(
  hotelId: string
): Promise<PerformanceReport> {
  const [queueLatency, webhookLatency, aiLatency, messageLatency, workerUtilization] =
    await Promise.all([
      getQueueLatency(),
      getWebhookLatency(),
      getAiLatency(hotelId, 60),
      getMessageLatency(hotelId, 60),
      getWorkerUtilization(),
    ]);

  return {
    generatedAt: new Date().toISOString(),
    database: {
      poolStats: getDbLatency(),
      workerUtilization,
      queueLatency,
    },
    webhook: webhookLatency,
    hotel: {
      [hotelId]: {
        aiLatencyMs: aiLatency,
        messageLatency,
      },
    },
  };
}

export async function runFullBenchmark(hotelId: string): Promise<{
  performanceReport: PerformanceReport;
  dbBenchmark: DbBenchmarkResult;
}> {
  const [performanceReport, dbBenchmark] = await Promise.all([
    getPerformanceReport(hotelId),
    runDbBenchmark(hotelId),
  ]);

  logger.info(
    {
      type: 'full_benchmark',
      hotelId,
      dbTotalMs: dbBenchmark.totalDurationMs,
    },
    '[Benchmark] Full benchmark completed'
  );

  return { performanceReport, dbBenchmark };
}
