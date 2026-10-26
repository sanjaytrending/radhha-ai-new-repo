/**
 * JJ NEXUS — Redis Client Singleton
 * Connects when REDIS_URL is set. Falls back gracefully when absent.
 * Safely bypassed in Edge Runtime environments (Next.js Middleware).
 *
 * Self-healing behaviour:
 *   - retryStrategy reconnects with capped exponential backoff (up to 50 attempts / ~4min)
 *   - Transient errors (ECONNREFUSED, MaxRetriesPerRequestError) are logged but
 *     do NOT permanently disable the client — ioredis recovers on its own.
 *   - If ioredis gives up (status → 'end'), the next getRedisClient() call
 *     recreates the client, allowing full recovery after prolonged outages.
 */

import { getChildLogger } from '../logger';

const logger = getChildLogger('redis');

let _client: any = null;
let _connectionFailed = false;
let _reconnectCount = 0;

export function getRedisClient(): any {
  // Edge runtime does not support TCP sockets or raw ioredis
  if (process.env.NEXT_RUNTIME === 'edge') {
    return null;
  }

  if (_connectionFailed) {
    // Only ever true after a non-recoverable init failure (e.g. require('ioredis')
    // throws). Transient network errors are handled by retryStrategy and never
    // set this flag.
    return null;
  }
  if (_client) {
    if (_client.status === 'end') {
      // ioredis gave up after exhausting retryStrategy. Recreate on next call.
      logger.warn({ reconnectCount: _reconnectCount }, 'Redis client reached end state — will recreate on next call');
      _client = null;
    } else {
      return _client;
    }
  }

  const redisUrl = process.env.REDIS_URL;
  if (!redisUrl) return null;

  try {
    // Dynamically require ioredis to prevent import errors in Edge Runtime
    let Redis = require('ioredis');
    if (Redis && Redis.default) {
      Redis = Redis.default;
    }
    
    _client = new Redis(redisUrl, {
      maxRetriesPerRequest: 1,
      enableReadyCheck: false,
      lazyConnect: false,
      connectTimeout: 2000,
      enableOfflineQueue: false, // Fail fast instead of queuing commands when offline
      commandTimeout: 1000,      // Timeout commands quickly
      // Reconnect with capped exponential backoff so a transient Redis
      // restart/blip recovers without a manual container restart.
      // 50 attempts × 5s cap ≈ ~4 minutes of sustained downtime coverage.
      retryStrategy: (times: number) => {
        if (times > 50) {
          // Give up after sustained failures; cache/DB-path fallbacks cover this.
          logger.error({ attempts: times }, 'Redis retryStrategy exhausted — giving up');
          return null;
        }
        const delay = Math.min(times * 200, 5000);
        if (times % 10 === 0) {
          logger.warn({ attempt: times, nextDelayMs: delay }, 'Redis reconnection in progress');
        }
        return delay;
      },
    });

    _client.on('error', (err: any) => {
      // Transient errors (ECONNREFUSED, MaxRetriesPerRequestError,
      // brief network drops) are expected and recover via retryStrategy.
      // Do NOT permanently disable the client here — that previously left
      // Redis dead for the entire process lifetime even after recovery.
      logger.error({ error: err?.message || String(err) }, 'Redis client error');
    });

    _client.on('connect', () => {
      logger.info('Redis connected successfully');
    });

    _client.on('ready', () => {
      logger.info({ reconnectCount: _reconnectCount }, 'Redis ready — accepting commands');
    });

    _client.on('reconnecting', () => {
      _reconnectCount++;
      logger.info({ reconnectCount: _reconnectCount }, 'Redis reconnecting');
    });

    _client.on('close', () => {
      logger.warn('Redis connection closed');
    });

    return _client;
  } catch (err) {
    logger.error({ error: err instanceof Error ? err.message : String(err) }, 'Redis init failed — permanently disabled for this process');
    _connectionFailed = true;
    return null;
  }
}

/**
 * Returns whether the Redis client is currently connected and ready.
 */
export function isRedisAvailable(): boolean {
  if (!_client) return false;
  try {
    return _client.status === 'ready' || _client.status === 'wait' || _client.status === 'connect';
  } catch {
    return false;
  }
}

/**
 * Returns the total number of reconnection attempts since startup.
 */
export function getRedisReconnectCount(): number {
  return _reconnectCount;
}

export async function closeRedis(): Promise<void> {
  if (_client) {
    logger.info('Closing Redis connection...');
    try {
      await _client.quit();
    } catch (err) {
      logger.warn({ error: err instanceof Error ? err.message : String(err) }, 'Redis quit failed — destroying connection');
      _client.disconnect();
    }
    _client = null;
    // Do NOT set _connectionFailed — a subsequent getRedisClient() call
    // should be able to reconnect after an intentional close.
    logger.info('Redis connection closed');
  }
}
