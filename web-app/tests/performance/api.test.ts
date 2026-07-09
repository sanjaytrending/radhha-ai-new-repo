import { describe, it, expect, vi, beforeEach } from 'vitest';

const { mockQuery, mockTenantQuery } = vi.hoisted(() => ({
  mockQuery: vi.fn(),
  mockTenantQuery: vi.fn(),
}));

vi.mock('@/lib/db/client', () => ({
  db: {
    query: mockQuery,
    tenantQuery: mockTenantQuery,
    getClient: vi.fn(),
    tenantTransaction: vi.fn(),
    getPoolStats: vi.fn(() => ({
      writer: { totalCount: 5, idleCount: 3, waitingCount: 0 },
      reader: { totalCount: 5, idleCount: 3, waitingCount: 0 },
    })),
  },
}));

vi.mock('@/lib/logger', () => ({
  logger: {
    info: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
  },
  getChildLogger: vi.fn(() => ({
    info: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
  })),
}));

import { measureLatency, getWebhookLatency, getAiLatency } from '@/lib/performance';

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

describe('API Performance', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('measureLatency', () => {
    it('should measure execution time of a fast function', async () => {
      const { result, durationMs } = await measureLatency(
        async () => 'fast-response',
        'fast-test',
      );

      expect(result).toBe('fast-response');
      expect(durationMs).toBeGreaterThanOrEqual(0);
    });

    it('should measure execution time of a slow function under 500ms', async () => {
      const { result, durationMs } = await measureLatency(
        async () => {
          await delay(10);
          return 'slow-response';
        },
        'slow-test',
      );

      expect(result).toBe('slow-response');
      expect(durationMs).toBeGreaterThanOrEqual(10);
      expect(durationMs).toBeLessThan(500);
    });

    it('should propagate errors from wrapped function', async () => {
      const testError = new Error('Intentional failure');

      await expect(
        measureLatency(
          async () => {
            throw testError;
          },
          'error-test',
        ),
      ).rejects.toThrow('Intentional failure');
    });

    it('should handle concurrent function execution', async () => {
      const concurrency = 10;
      const promises = Array.from({ length: concurrency }, (_, i) =>
        measureLatency(async () => `task-${i}`, `concurrent-${i}`),
      );

      const results = await Promise.all(promises);

      expect(results).toHaveLength(concurrency);
      for (const r of results) {
        expect(r.result).toBeDefined();
        expect(r.durationMs).toBeGreaterThanOrEqual(0);
      }
    });
  });

  describe('getWebhookLatency', () => {
    it('should return webhook processing metrics', async () => {
      mockQuery.mockResolvedValueOnce({
        rows: [{ events_last_hour: 42, avg_processing_ms: 150.5 }],
        rowCount: 1,
      });

      const result = await getWebhookLatency();

      expect(result.eventsLastHour).toBe(42);
      expect(result.averageProcessingMs).toBe(150.5);
    });

    it('should handle no webhook events', async () => {
      mockQuery.mockResolvedValueOnce({
        rows: [{ events_last_hour: 0, avg_processing_ms: 0 }],
        rowCount: 1,
      });

      const result = await getWebhookLatency();

      expect(result.eventsLastHour).toBe(0);
      expect(result.averageProcessingMs).toBe(0);
    });
  });

  describe('getAiLatency', () => {
    it('should return average AI response time under 500ms for a hotel', async () => {
      mockTenantQuery.mockResolvedValueOnce({
        rows: [{ avg_response_ms: 320 }],
        rowCount: 1,
      });

      const result = await getAiLatency('hotel-1', 60);

      expect(result).toBe(320);
      expect(mockTenantQuery).toHaveBeenCalledWith(
        'hotel-1',
        expect.stringContaining('ai_token_logs'),
        ['hotel-1', 60],
      );
    });

    it('should return 0 when no AI calls exist', async () => {
      mockTenantQuery.mockResolvedValueOnce({
        rows: [{ avg_response_ms: 0 }],
        rowCount: 1,
      });

      const result = await getAiLatency('hotel-empty', 60);

      expect(result).toBe(0);
    });
  });
});
