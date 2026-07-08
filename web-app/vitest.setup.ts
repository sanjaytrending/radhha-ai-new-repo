/**
 * Vitest global setup — prevent real connections from hanging tests.
 * Mocks external I/O (Redis, DB) and sets test-safe env vars.
 */

// Set required environment variables for tests BEFORE any import
process.env.NEXTAUTH_SECRET = 'test-nextauth-secret-key-for-unit-tests-1234567890';
// @ts-expect-error - overriding readonly NODE_ENV property
process.env.NODE_ENV = 'test';
process.env.WHATSAPP_DEV_MODE = 'false';
process.env.AI_ALLOW_MOCK_FALLBACK = 'false';
process.env.REDIS_URL = ''; // Disable Redis in tests — prevents open handle
process.env.CLAMAV_HOST = ''; // Disable ClamAV in tests — prevents TCP socket hang

import { vi, afterAll } from 'vitest';

// Mock ioredis to prevent real TCP connections that keep event loop alive
vi.mock('ioredis', () => {
  const RedisMock = vi.fn().mockImplementation(() => ({
    ping: vi.fn().mockResolvedValue('PONG'),
    get: vi.fn().mockResolvedValue(null),
    set: vi.fn().mockResolvedValue('OK'),
    del: vi.fn().mockResolvedValue(1),
    setex: vi.fn().mockResolvedValue('OK'),
    incr: vi.fn().mockResolvedValue(1),
    expire: vi.fn().mockResolvedValue(1),
    quit: vi.fn().mockResolvedValue('OK'),
    disconnect: vi.fn(),
    on: vi.fn().mockReturnThis(),
    status: 'ready',
  }));
  return { default: RedisMock };
});

// Cleanup after all tests complete
afterAll(async () => {
  // Force cleanup any lingering handles
  vi.restoreAllMocks();
});
