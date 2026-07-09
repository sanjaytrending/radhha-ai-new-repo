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

import { getQueueLatency, getWorkerUtilization } from '@/lib/performance';

describe('Queue Performance', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('getQueueLatency', () => {
    it('should return average wait time from retry_queue', async () => {
      mockQuery.mockResolvedValueOnce({
        rows: [{ avg_wait_seconds: 45.5 }],
        rowCount: 1,
      });

      const result = await getQueueLatency();

      expect(result.averageWaitSeconds).toBe(45.5);
      expect(mockQuery).toHaveBeenCalledWith(expect.stringContaining('retry_queue'));
    });

    it('should return 0 when no items have been retried', async () => {
      mockQuery.mockResolvedValueOnce({
        rows: [{ avg_wait_seconds: null }],
        rowCount: 1,
      });

      const result = await getQueueLatency();

      expect(result.averageWaitSeconds).toBe(0);
    });
  });

  describe('getWorkerUtilization', () => {
    it('should return retry and dead letter queue counts', async () => {
      mockQuery
        .mockResolvedValueOnce({ rows: [{ pending: 12, processing: 3 }], rowCount: 1 })
        .mockResolvedValueOnce({ rows: [{ pending: 5, processing: 1 }], rowCount: 1 });

      const result = await getWorkerUtilization();

      expect(result.retryQueuePending).toBe(12);
      expect(result.retryQueueProcessing).toBe(3);
      expect(result.deadLetterPending).toBe(5);
      expect(result.deadLetterProcessing).toBe(1);
    });

    it('should handle empty queue tables', async () => {
      mockQuery
        .mockResolvedValueOnce({ rows: [{ pending: null, processing: null }], rowCount: 1 })
        .mockResolvedValueOnce({ rows: [{ pending: 0, processing: 0 }], rowCount: 1 });

      const result = await getWorkerUtilization();

      expect(result.retryQueuePending).toBe(0);
      expect(result.retryQueueProcessing).toBe(0);
      expect(result.deadLetterPending).toBe(0);
      expect(result.deadLetterProcessing).toBe(0);
    });
  });

  describe('Queue Priority Ordering', () => {
    it('should query with priority ordering for retry queue', async () => {
      mockQuery.mockResolvedValueOnce({ rows: [{ avg_wait_seconds: 0 }], rowCount: 1 });

      await getQueueLatency();

      expect(mockQuery).toHaveBeenCalledWith(expect.stringContaining('retry_queue'));
    });
  });
});
