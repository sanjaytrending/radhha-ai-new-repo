/**
 * Radha AI — Redis Client Singleton
 * Connects when REDIS_URL is set. Falls back gracefully when absent.
 * Safely bypassed in Edge Runtime environments (Next.js Middleware).
 */

let _client: any = null;
let _connectionFailed = false;
let _reconnectCount = 0;

export function getRedisReconnectCount(): number {
  return _reconnectCount;
}

export function getRedisClient(): any {
  // Edge runtime does not support TCP sockets or raw ioredis
  if (process.env.NEXT_RUNTIME === 'edge') {
    return null;
  }

  if (_connectionFailed) return null;
  if (_client) return _client;

  const redisUrl = process.env.REDIS_URL;
  if (!redisUrl) return null;

  try {
    // Dynamically require ioredis to prevent import errors in Edge Runtime
    const Redis = require('ioredis');
    
    _client = new Redis(redisUrl, {
      maxRetriesPerRequest: 2,
      enableReadyCheck: true,
      lazyConnect: false,
      connectTimeout: 5000,
    });

    _client.on('error', (err: any) => {
      console.error('[Redis Client Error]:', err.message);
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
 * Returns true if Redis is available and connected.
 */
export function isRedisAvailable(): boolean {
  if (process.env.NEXT_RUNTIME === 'edge') {
    return false;
  }
  const client = getRedisClient();
  if (!client) return false;
  return client.status === 'ready' || client.status === 'connect';
}

/**
 * Gracefully disconnects the Redis client.
 */
export async function disconnectRedis(): Promise<void> {
  if (_client) {
    await _client.quit();
    _client = null;
  }
}
