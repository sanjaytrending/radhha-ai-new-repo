/**
 * Radha AI — Redis Client Singleton
 * Connects when REDIS_URL is set. Falls back gracefully when absent.
 * Safely bypassed in Edge Runtime environments (Next.js Middleware).
 */

let _client: any = null;
let _connectionFailed = false;
let _reconnectCount = 0;

export function getRedisClient(): any {
  // Edge runtime does not support TCP sockets or raw ioredis
  if (process.env.NEXT_RUNTIME === 'edge') {
    return null;
  }

  if (_connectionFailed) {
    if (process.env.NODE_ENV === 'development') {
      _connectionFailed = false;
    } else {
      return null;
    }
  }
  if (_client) {
    if (_client.status === 'end') {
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
    });

    _client.on('error', (err: any) => {
      console.error('[Redis Client Error]:', err.message);
      if (err.code === 'ECONNREFUSED' || err.message?.includes('MaxRetriesPerRequestError')) {
        _connectionFailed = true;
        console.warn('[Redis] Connection failed or refused. Bypassing Redis cache for performance.');
        // Clean up the client to prevent continuous reconnect loops in background
        try {
          _client.disconnect();
        } catch (_) {}
      }
    });

    _client.on('connect', () => {
      console.log('[Redis] Connected successfully.');
    });

    _client.on('reconnecting', () => {
      _reconnectCount++;
    });

    return _client;
  } catch (err) {
    console.error('[Redis Init Failed]:', err);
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
    console.log('Closing Redis connection...');
    await _client.quit();
    _client = null;
    console.log('Redis connection closed.');
  }
}
