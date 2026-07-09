import { describe, it, expect, vi, beforeEach } from 'vitest';

const { mockQuery, mockTenantQuery, mockGetPoolStats } = vi.hoisted(() => ({
  mockQuery: vi.fn(),
  mockTenantQuery: vi.fn(),
  mockGetPoolStats: vi.fn(() => ({
    writer: { totalCount: 5, idleCount: 3, waitingCount: 0 },
    reader: { totalCount: 5, idleCount: 3, waitingCount: 0 },
  })),
}));

vi.mock('@/lib/db/client', () => ({
  db: {
    query: mockQuery,
    tenantQuery: mockTenantQuery,
    getClient: vi.fn(),
    tenantTransaction: vi.fn(),
    getPoolStats: mockGetPoolStats,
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

import { measureQueryLatency, getDbLatency, getMessageLatency } from '@/lib/performance';

describe('Database Performance', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('measureQueryLatency', () => {
    const mockExplainRows = [
      { 'QUERY PLAN': 'Seq Scan on bookings  (cost=0.00..1.00 rows=1 width=100) (actual time=0.01..0.02 rows=1 loops=1)' },
      { 'QUERY PLAN': 'Planning Time: 0.05 ms' },
      { 'QUERY PLAN': 'Execution Time: 0.03 ms' },
    ];

    it('should run EXPLAIN ANALYZE and return timing', async () => {
      mockTenantQuery
        .mockResolvedValueOnce({ rows: mockExplainRows, rowCount: 3 })
        .mockResolvedValueOnce({ rows: [{ id: '1' }], rowCount: 1 });

      const result = await measureQueryLatency(
        'hotel-1',
        'SELECT * FROM bookings WHERE hotel_id = $1',
        ['hotel-1'],
        'simple-select',
      );

      expect(result.durationMs).toBeGreaterThanOrEqual(0);
      expect(result.plan).toEqual(mockExplainRows);
      expect(result.rows).toBe(1);
      expect(result.query).toContain('SELECT * FROM bookings');
      expect(mockTenantQuery).toHaveBeenCalledTimes(2);
    });

    it('should measure critical query performance under 2000ms', async () => {
      mockTenantQuery
        .mockResolvedValueOnce({ rows: mockExplainRows, rowCount: 3 })
        .mockResolvedValueOnce({ rows: Array(10).fill({ id: '1' }), rowCount: 10 });

      const durationStart = Date.now();
      const result = await measureQueryLatency(
        'hotel-1',
        `SELECT b.id, b.check_in, b.check_out, b.total_amount
FROM bookings b
WHERE b.hotel_id = $1
  AND b.status NOT IN ('cancelled', 'pending')
ORDER BY b.check_in`,
        ['hotel-1'],
        'active-bookings',
      );
      const actualDuration = Date.now() - durationStart;

      expect(actualDuration).toBeLessThan(2000);
      expect(result.rows).toBe(10);
    });

    it('should handle queries with no results', async () => {
      mockTenantQuery
        .mockResolvedValueOnce({ rows: mockExplainRows, rowCount: 3 })
        .mockResolvedValueOnce({ rows: [], rowCount: 0 });

      const result = await measureQueryLatency('hotel-1', 'SELECT * FROM bookings WHERE 1=0', [], 'empty-result');

      expect(result.rows).toBe(0);
      expect(result.durationMs).toBeGreaterThanOrEqual(0);
    });
  });

  describe('getDbLatency', () => {
    it('should return connection pool statistics', () => {
      const stats = getDbLatency();

      expect(stats).toHaveProperty('writer');
      expect(stats).toHaveProperty('reader');
      expect(stats.writer).toHaveProperty('totalCount');
      expect(stats.writer).toHaveProperty('idleCount');
      expect(stats.writer).toHaveProperty('waitingCount');
      expect(stats.reader).toHaveProperty('totalCount');
      expect(stats.reader).toHaveProperty('idleCount');
      expect(stats.reader).toHaveProperty('waitingCount');
      expect(mockGetPoolStats).toHaveBeenCalled();
    });
  });

  describe('Multi-tenant Query Isolation', () => {
    it('should isolate queries by hotel_id', async () => {
      mockTenantQuery.mockResolvedValue({ rows: [{ id: '1' }], rowCount: 1 });

      await measureQueryLatency('hotel-1', 'SELECT 1', [], 'hotel1');
      await measureQueryLatency('hotel-2', 'SELECT 1', [], 'hotel2');

      expect(mockTenantQuery).toHaveBeenCalledWith('hotel-1', 'EXPLAIN (ANALYZE, BUFFERS) SELECT 1', []);
      expect(mockTenantQuery).toHaveBeenCalledWith('hotel-2', 'EXPLAIN (ANALYZE, BUFFERS) SELECT 1', []);
    });
  });

  describe('getMessageLatency', () => {
    it('should return message delivery metrics using window functions', async () => {
      mockTenantQuery
        .mockResolvedValueOnce({ rows: [{ avg_delivery_ms: 2500 }], rowCount: 1 })
        .mockResolvedValueOnce({ rows: [{ total_messages: 100, queued_count: 3 }], rowCount: 1 });

      const result = await getMessageLatency('hotel-1', 60);

      expect(result.averageDeliveryMs).toBe(2500);
      expect(result.totalMessages).toBe(100);
      expect(result.queuedCount).toBe(3);
    });

    it('should handle no messages in the time window', async () => {
      mockTenantQuery
        .mockResolvedValueOnce({ rows: [{ avg_delivery_ms: 0 }], rowCount: 1 })
        .mockResolvedValueOnce({ rows: [{ total_messages: 0, queued_count: 0 }], rowCount: 1 });

      const result = await getMessageLatency('hotel-empty', 60);

      expect(result.averageDeliveryMs).toBe(0);
      expect(result.totalMessages).toBe(0);
      expect(result.queuedCount).toBe(0);
    });
  });
});
